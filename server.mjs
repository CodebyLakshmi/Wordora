import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load a local .env file when present; process/container environment values win.
try {
  const envText = await readFile(path.join(__dirname, '.env'), 'utf8');
  for (const line of envText.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
} catch { /* A .env file is optional. */ }
const DIST = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 3001);
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const cache = new Map();
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};

function send(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 12000) throw new Error('Request is too large.');
  }
  return JSON.parse(body || '{}');
}

async function translate(text, from, to) {
  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', text.slice(0, 450));
  url.searchParams.set('langpair', `${from}|${to}`);
  const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error('Translation service unavailable');
  const data = await response.json();
  const result = String(data?.responseData?.translatedText || '').trim();
  if (!result || result.toLowerCase() === text.trim().toLowerCase()) throw new Error('No translation found');
  return result;
}

async function dictionary(word) {
  const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { signal: AbortSignal.timeout(9000) });
  if (!response.ok) return null;
  const data = await response.json();
  const entry = data?.[0];
  if (!entry) return null;
  const meanings = entry.meanings || [];
  const definitions = meanings.flatMap(item => (item.definitions || []).map(def => ({ ...def, partOfSpeech: item.partOfSpeech })));
  const first = definitions.find(item => item.definition);
  if (!first) return null;
  const synonyms = [...new Set(definitions.flatMap(item => item.synonyms || []))].slice(0, 6);
  const antonyms = [...new Set(definitions.flatMap(item => item.antonyms || []))].slice(0, 6);
  return {
    word: String(entry.word || word), meaning: String(first.definition),
    example: String(first.example || `I learned the word ${word} today.`),
    pronunciation: String(entry.phonetic || entry.phonetics?.find(item => item.text)?.text || ''),
    partOfSpeech: String(first.partOfSpeech || ''), synonyms, antonyms
  };
}

async function geminiMeaning(text, inputLanguage) {
  const prompt = `You are Wordora, a careful bilingual English-Tamil vocabulary teacher. Explain the requested single word or short expression: ${JSON.stringify(text)}. Input language hint: ${inputLanguage}. Identify the intended English/Tamil word. If it is an ambiguous word, give the most common meanings and note ambiguity briefly. Do not invent a meaning for an unrecognised or misspelled word; return an error if you cannot confidently identify it. Return ONLY valid JSON with this exact schema: {"word":"canonical word in its original script where appropriate","meaning":"simple, accurate English meaning","tamil":"natural, accurate Tamil explanation in Tamil script","example":"one natural English example sentence using the word","exampleTamil":"natural Tamil translation of that example","pronunciation":"short learner-friendly pronunciation cue for English words, otherwise empty string","partOfSpeech":"noun/verb/adjective/etc.","synonyms":["..."],"antonyms":["..."]}. Keep explanations concise and suitable for learners. For Tamil input, provide the Tamil word and its English equivalent/meaning. Do not output markdown.`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } }),
    signal: AbortSignal.timeout(18000)
  });
  if (!response.ok) throw new Error(`Gemini request failed (${response.status})`);
  const data = await response.json();
  const raw = data?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
  const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim());
  if (!parsed.word || !parsed.meaning || !parsed.tamil || !parsed.example) throw new Error('AI returned an incomplete explanation');
  return {
    word: String(parsed.word), meaning: String(parsed.meaning), tamil: String(parsed.tamil),
    example: String(parsed.example), exampleTamil: String(parsed.exampleTamil || ''),
    pronunciation: String(parsed.pronunciation || ''), partOfSpeech: String(parsed.partOfSpeech || ''),
    synonyms: Array.isArray(parsed.synonyms) ? parsed.synonyms.slice(0, 6).map(String) : [],
    antonyms: Array.isArray(parsed.antonyms) ? parsed.antonyms.slice(0, 6).map(String) : [],
    source: 'Gemini AI'
  };
}

async function fallbackMeaning(text) {
  const isTamil = /[\u0B80-\u0BFF]/.test(text);
  let englishWord = text.trim();
  if (isTamil) englishWord = await translate(text, 'ta', 'en');
  const candidates = englishWord.toLowerCase().replace(/[^a-z\s-]/g, ' ').trim().split(/\s+/).filter(Boolean);
  let definition = null;
  for (const candidate of candidates.slice(0, 4)) {
    definition = await dictionary(candidate);
    if (definition) break;
  }
  if (!definition) throw new Error('No verified dictionary entry was found. Try another spelling or add an API key for AI explanations.');
  const tamilMeaning = await translate(definition.meaning, 'en', 'ta');
  let exampleTamil = '';
  try { exampleTamil = await translate(definition.example, 'en', 'ta'); } catch { /* Tamil example translation is optional in fallback mode. */ }
  return { ...definition, tamil: tamilMeaning, exampleTamil, source: 'Free dictionary + translation' };
}

async function getMeaning(text, inputLanguage) {
  const key = `${inputLanguage}:${text.trim().toLocaleLowerCase()}`;
  if (cache.has(key)) return cache.get(key);
  let result;
  if (GEMINI_API_KEY) {
    try { result = await geminiMeaning(text, inputLanguage); }
    catch (error) { console.warn('Gemini unavailable; trying free fallback:', error.message); }
  }
  if (!result) result = await fallbackMeaning(text);
  if (cache.size > 500) cache.clear();
  cache.set(key, result);
  return result;
}

async function serveStatic(req, res) {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const requested = path.normalize(path.join(DIST, pathname));
  if (!requested.startsWith(DIST)) return send(res, 400, { error: 'Invalid path' });
  let target = requested;
  try {
    const info = await stat(target);
    if (info.isDirectory()) target = path.join(target, 'index.html');
  } catch { target = path.join(DIST, 'index.html'); }
  try {
    const data = await readFile(target);
    res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { status: 'ok', aiConfigured: Boolean(GEMINI_API_KEY) });
  if (req.method === 'POST' && req.url === '/api/meaning') {
    try {
      const body = await readBody(req);
      const text = String(body.text || '').trim();
      if (!text || text.length > 160) return send(res, 400, { error: 'Enter a word or short phrase (maximum 160 characters).' });
      const inputLanguage = body.inputLanguage === 'ta' ? 'ta' : 'en';
      const result = await getMeaning(text, inputLanguage);
      return send(res, 200, result);
    } catch (error) {
      return send(res, 503, { error: error.message || 'Meaning service is temporarily unavailable.' });
    }
  }
  if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res);
  send(res, 405, { error: 'Method not allowed' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Wordora is running on http://0.0.0.0:${PORT}`);
  console.log(GEMINI_API_KEY ? `Gemini enabled (${GEMINI_MODEL})` : 'No Gemini key: free dictionary fallback is enabled.');
});
