import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp,
  Clock3, Flame, Headphones, Home, Languages, Mic, MicOff, Plus, Search, Settings,
  Sparkles, Target, Trash2, Volume2, X, Trophy, Brain, Menu
} from 'lucide-react';
import { vocabulary, type DictionaryWord } from './data/vocabulary';

type Section = 'home' | 'words' | 'revision' | 'progress';
type SavedWord = DictionaryWord & {
  id: string;
  addedAt: string;
  lastViewedAt: string;
  nextReviewAt: string;
  reviewStage: number;
  status: 'Learning' | 'Remembered' | 'Needs Practice';
  reviews: number;
  correct: number;
  context: string;
};
type Recognition = { new (): SpeechRecognitionLike };
type SpeechRecognitionLike = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives?: number;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort?: () => void;
};
declare global {
  interface Window {
    SpeechRecognition?: Recognition;
    webkitSpeechRecognition?: Recognition;
  }
}

const STORE = 'wordora_saved_words_v1';
const SETTINGS = 'wordora_settings_v1';
const today = () => new Date().toISOString();
const plusDays = (date: Date, days: number) => new Date(date.getTime() + days * 86400000).toISOString();
const safeRead = (): SavedWord[] => {
  try { return JSON.parse(localStorage.getItem(STORE) || '[]') as SavedWord[]; }
  catch { return []; }
};
const normalize = (value: string) => value.toLocaleLowerCase('en-IN').normalize('NFC').replace(/[^\p{L}\p{M}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
const extractWord = (raw: string) => {
  const cleaned = raw.trim().replace(/[?!."']/g, ' ').replace(/\s+/g, ' ');
  const tanglish = cleaned.match(/^(.+?)(?:-?\s*na\s+enna meaning|\s+meaning)$/i);
  const candidate = (tanglish?.[1] || cleaned).split(/\s+/).filter(Boolean);
  return candidate.length ? candidate[candidate.length - 1] : '';
};
const hasTamil = (value: string) => /[\u0B80-\u0BFF]/.test(value);
const tanglishAliases: Record<string, string> = {
  anbu:'love', azhagu:'beautiful', arivu:'knowledge', amaithi:'peace', aarvam:'interest', uthavi:'help', unmai:'truth', uzhaippu:'effort', uruthi:'determination', ookkam:'motivation', kanavu:'dream', kavalai:'worry', karunai:'compassion', katral:'learning', kelvi:'question', vetri:'success', vaaippu:'opportunity', muyarchi:'effort', magizhchi:'happiness', nandri:'gratitude', nermai:'honesty', porumai:'patience', poruppu:'responsibility', thiramai:'skill', thunivu:'courage', nambikkai:'trust', natpu:'friendship', paathukaappu:'safety', puthumai:'innovation', thiran:'ability', thittam:'plan', theervu:'solution', mathippu:'value', maatram:'change', nokkam:'purpose', payirchi:'practice', anubavam:'experience', thodarbu:'communication'
};
const tamilAliases: Record<string, string> = {
  'அன்பு':'love','அழகு':'beautiful','அறிவு':'knowledge','அமைதி':'peace','ஆர்வம்':'interest','இன்பம்':'happiness','உதவி':'help','உண்மை':'truth','உழைப்பு':'effort','உறுதி':'confidence','ஊக்கம்':'motivation','எளிமை':'simple','ஒத்துழைப்பு':'collaborate','கனவு':'dream','கவலை':'worry','கருணை':'compassion','கற்றல்':'learning','கேள்வி':'question','சாதனை':'achievement','சிந்தனை':'thought','சுதந்திரம்':'freedom','சிறப்பு':'special','திறமை':'skill','துணிவு':'courage','நம்பிக்கை':'trust','நன்றி':'gratitude','நேர்மை':'honesty','பொறுமை':'patience','பொறுப்பு':'responsibility','மகிழ்ச்சி':'happiness','முயற்சி':'effort','முன்னேற்றம்':'progress','வெற்றி':'success','வாய்ப்பு':'opportunity','விளக்கம்':'explanation','விடாமுயற்சி':'perseverance','வேகம்':'speed','நட்பு':'friendship','பாதுகாப்பு':'safety','புதுமை':'innovation','திறன்':'ability','திட்டம்':'plan','தீர்வு':'solution','மதிப்பு':'value','மாற்றம்':'change','நோக்கம்':'purpose','பயன்':'benefit','பயிற்சி':'practice','அனுபவம்':'experience','தொடர்பு':'communication'
};
async function translateText(text: string, from: 'ta'|'en', to: 'ta'|'en'): Promise<string> {
  const response = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|${to}`);
  if (!response.ok) throw new Error('Translation service unavailable');
  const data = await response.json();
  const translated = String(data?.responseData?.translatedText || '').trim();
  if (!translated || translated.toLowerCase() === text.trim().toLowerCase()) throw new Error('No translation found');
  return translated;
}
async function fetchEnglishDefinition(word: string): Promise<DictionaryWord | null> {
  const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
  if (!response.ok) return null;
  const data = await response.json();
  const entry = data?.[0];
  const meaning = entry?.meanings?.flatMap((m: any) => m.definitions || []).find((d: any) => d.definition)?.definition;
  if (!meaning) return null;
  return { word: String(entry.word || word).toLowerCase(), meaning: String(meaning), tamil: '', example: String(entry.meanings?.[0]?.definitions?.find((d: any) => d.example)?.example || `I learned the word ${word} today.`), pronunciation: String(entry.phonetic || entry.phonetics?.find((x: any) => x.text)?.text || '') };
}
const formatDate = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
// Revision is due by the displayed calendar day, not the exact hour the word was added.
const localDayNumber = (value: string | Date) => { const date = new Date(value); return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime(); };

export default function App() {
  const [section, setSection] = useState<Section>('home');
  const [saved, setSaved] = useState<SavedWord[]>(safeRead);
  const [query, setQuery] = useState('');
  const [input, setInput] = useState('');
  const [inputLang, setInputLang] = useState('en-IN');
  const [focusLang, setFocusLang] = useState('both');
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [notice, setNotice] = useState('');
  const [current, setCurrent] = useState<SavedWord | null>(null);
  const [filter, setFilter] = useState('All');
  const [reviewIndex, setReviewIndex] = useState(0);
  const [sessionWords, setSessionWords] = useState<SavedWord[]>([]);
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState('');
  const [reviewMode, setReviewMode] = useState<'meaning' | 'usage' | 'voice'>('meaning');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pendingText, setPendingText] = useState('');
  const [reminders, setReminders] = useState(true);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechErrorRef = useRef(false);
  const pendingTextRef = useRef('');
  const transcriptRef = useRef('');
  useEffect(() => { pendingTextRef.current = pendingText; }, [pendingText]);
  useEffect(() => { transcriptRef.current = transcript; }, [transcript]);

  useEffect(() => { localStorage.setItem(STORE, JSON.stringify(saved)); }, [saved]);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS) || '{}');
      if (s.inputLang) setInputLang(s.inputLang);
      if (s.focusLang) setFocusLang(s.focusLang);
      if (typeof s.reminders === 'boolean') setReminders(s.reminders);
    } catch { /* start with defaults */ }
  }, []);
  useEffect(() => {
    localStorage.setItem(SETTINGS, JSON.stringify({ inputLang, focusLang, reminders }));
  }, [inputLang, focusLang, reminders]);

  useEffect(() => {
    if (!reminders || !saved.length || !('Notification' in window) || Notification.permission !== 'granted') return;
    const dueCount = saved.filter(w => localDayNumber(w.nextReviewAt) <= localDayNumber(new Date())).length;
    if (!dueCount) return;
    const key = 'wordora_last_due_notice';
    const stamp = dayKey(new Date());
    if (localStorage.getItem(key) !== stamp) {
      new Notification('Wordora revision reminder', {
        body: `${dueCount} word${dueCount === 1 ? ' is' : 's are'} ready for revision. Open Wordora to practise.`,
      });
      localStorage.setItem(key, stamp);
    }
  }, [saved, reminders]);

  const dueWords = useMemo(() => saved.filter(w => localDayNumber(w.nextReviewAt) <= localDayNumber(new Date())), [saved]);
  const remembered = saved.filter(w => w.status === 'Remembered').length;
  const needsPractice = saved.filter(w => w.status === 'Needs Practice').length;
  const totalReviews = saved.reduce((n, w) => n + w.reviews, 0);
  const totalCorrect = saved.reduce((n, w) => n + w.correct, 0);
  const accuracy = totalReviews ? Math.round(totalCorrect / totalReviews * 100) : 0;
  const recentWords = [...saved].sort((a,b) => b.lastViewedAt.localeCompare(a.lastViewedAt)).slice(0,4);

  function tell(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3200);
  }

  async function lookup(raw: string) {
    const cleaned = raw.trim();
    const target = extractWord(cleaned);
    if (!target) { tell('Please say or type a word first.'); return; }
    const findLocal = (text: string) => {
      const normalized = ` ${normalize(text)} `;
      const words = vocabulary.filter(item => normalized.includes(` ${normalize(item.word)} `));
      return words.sort((a, b) => b.word.length - a.word.length)[0];
    };
    let found: DictionaryWord | undefined = findLocal(cleaned) || vocabulary.find(item => normalize(item.word) === normalize(target));

    // Ask Wordora's same-origin backend for an AI explanation first. The backend
    // works without a Gemini key and falls back to public dictionary/translation APIs.
    if (!found) {
      try {
        const response = await fetch('/api/meaning', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleaned,
            inputLanguage: hasTamil(cleaned) ? 'ta' : (inputLang.startsWith('ta') ? 'ta' : 'en')
          })
        });
        if (response.ok) {
          const data = await response.json();
          if (data?.word && data?.meaning && data?.tamil) {
            found = {
              word: String(data.word),
              meaning: String(data.meaning),
              tamil: String(data.tamil),
              example: String(data.example || `I learned the word ${data.word} today.`),
              pronunciation: String(data.pronunciation || ''),
              exampleTamil: String(data.exampleTamil || ''),
              partOfSpeech: String(data.partOfSpeech || ''),
              synonyms: Array.isArray(data.synonyms) ? data.synonyms.map(String) : [],
              antonyms: Array.isArray(data.antonyms) ? data.antonyms.map(String) : [],
              source: String(data.source || 'Wordora meaning engine')
            };
          }
        }
      } catch {
        // Continue to the existing direct dictionary/translation fallback below.
      }
    }

    if (!found) {
      const romanized = Object.entries(tanglishAliases).find(([alias]) => ` ${normalize(cleaned)} `.includes(` ${alias} `));
      if (romanized) {
        found = vocabulary.find(item => normalize(item.word) === normalize(romanized[1]));
        if (!found) {
          try { found = (await fetchEnglishDefinition(romanized[1])) || undefined; } catch { /* Use translation fallback below. */ }
        }
        if (found && !found.tamil) {
          try { found.tamil = await translateText(found.meaning, 'en', 'ta'); }
          catch { found.tamil = 'தமிழ் மொழிபெயர்ப்பு தற்போது கிடைக்கவில்லை.'; }
        }
      }
    }

    // Tamil-script lookup: first check curated aliases, then translate the phrase to English.
    if (!found && hasTamil(cleaned)) {
      const alias = Object.entries(tamilAliases).find(([ta]) => cleaned.includes(ta));
      if (alias) {
        found = vocabulary.find(item => normalize(item.word) === normalize(alias[1]));
        if (!found) {
          try { const definition = await fetchEnglishDefinition(alias[1]); if (definition) found = definition; } catch { /* Try translation below. */ }
        }
      }
      if (!found) {
        try {
          const translated = await translateText(cleaned, 'ta', 'en');
          found = findLocal(translated) || vocabulary.find(item => normalize(item.word) === normalize(extractWord(translated)));
          if (!found) {
            const candidates = normalize(translated).split(' ').filter(word => word.length > 2 && !['the','and','for','you','are','is','was','what','this','that','with','meaning'].includes(word)).slice(0, 5);
            for (const candidate of candidates) {
              const definition = await fetchEnglishDefinition(candidate);
              if (definition) { found = definition; break; }
            }
          }
          if (found && !found.tamil) {
            try { found.tamil = await translateText(found.meaning, 'en', 'ta'); }
            catch { found.tamil = 'தமிழ் மொழிபெயர்ப்பு தற்போது கிடைக்கவில்லை.'; }
          }
        } catch { /* Continue to the clear fallback below. */ }
      }
    }

    // Online dictionary fallback expands coverage beyond the bundled starter vocabulary.
    if (!found && /^[a-z][a-z-]*$/i.test(target)) {
      try {
        const definition = await fetchEnglishDefinition(target);
        if (definition) {
          try { definition.tamil = await translateText(definition.meaning, 'en', 'ta'); }
          catch { definition.tamil = 'தமிழ் மொழிபெயர்ப்பு தற்போது கிடைக்கவில்லை.'; }
          found = definition;
        }
      } catch { /* Offline mode remains usable with the built-in dictionary. */ }
    }
    if (!found) {
      tell(hasTamil(cleaned)
        ? 'Could not identify that Tamil word. Try speaking it again slowly or type the word.'
        : `“${target}” was not found. Check the spelling or try again when internet access is available.`);
      return;
    }
    const existing = saved.find(item => item.word.toLowerCase() === found!.word.toLowerCase());
    const now = today();
    let entry: SavedWord;
    if (existing) {
      entry = { ...existing, ...found, tamil: found.tamil || existing.tamil, lastViewedAt: now, context: raw };
      setSaved(old => old.map(item => item.id === existing.id ? entry : item));
      tell(`${found.word} is already in My Words. Your word was updated.`);
    } else {
      entry = {
        ...found, id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        addedAt: now, lastViewedAt: now, nextReviewAt: plusDays(new Date(), 1),
        reviewStage: 0, status: 'Learning', reviews: 0, correct: 0, context: raw
      };
      setSaved(old => [entry, ...old]);
      tell(`${found.word} was automatically added to My Words.`);
    }
    setCurrent(entry);
    setInput('');
    setTranscript('');
    setPendingText('');
    setSection('home');
  }

  function finishListening() {
    const active = recognitionRef.current;
    if (active) active.stop();
  }

  function startListening() {
    if (listening) { finishListening(); return; }
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      tell('Voice recognition is not available in this browser. Use the text box below.');
      return;
    }
    try { recognitionRef.current?.abort?.(); } catch { /* No active session */ }
    const recognition = new Speech();
    recognitionRef.current = recognition;
    speechErrorRef.current = false;
    pendingTextRef.current = '';
    transcriptRef.current = 'Listening…';
    recognition.lang = inputLang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;
    recognition.onresult = (event: any) => {
      let finalText = '';
      let interimText = '';
      // Rebuild from the full result list so multiple speech chunks are never lost or duplicated.
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const alternatives = Array.from(result as any) as any[];
        const best = alternatives.sort((a, b) => (b.confidence || 0) - (a.confidence || 0))[0];
        const part = String(best?.transcript || result[0]?.transcript || '').trim();
        if (!part) continue;
        if (result.isFinal) finalText += `${finalText ? ' ' : ''}${part}`;
        else interimText += `${interimText ? ' ' : ''}${part}`;
      }
      const visible = [finalText, interimText].filter(Boolean).join(' ');
      setTranscript(visible || 'Listening…');
      transcriptRef.current = visible || 'Listening…';
      setPendingText(finalText.trim());
      pendingTextRef.current = finalText.trim();
    };
    recognition.onerror = (event: any) => {
      speechErrorRef.current = true;
      setListening(false);
      recognitionRef.current = null;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') tell('Microphone permission was blocked. Allow microphone access in your browser settings, or type instead.');
      else if (event.error === 'no-speech') tell('No speech was detected. Tap the microphone and speak a little closer to it.');
      else if (event.error !== 'aborted') tell('Voice recognition stopped. Please try again or use text input.');
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      if (speechErrorRef.current) return;
      const finalText = pendingTextRef.current || '';
      const visibleText = transcriptRef.current || '';
      const completeText = visibleText.replace(/^Listening…$/, '').trim() || finalText;
      if (completeText) {
        setPendingText(completeText);
        setShowConfirm(true);
      } else {
        tell('No speech was captured. Please try again.');
      }
    };
    try {
      setTranscript('Listening…');
      setPendingText('');
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      tell('Microphone could not start. Please use text input.');
    }
  }

  function speak(text: string, lang = 'en-IN') {
    if (!('speechSynthesis' in window)) { tell('Audio playback is not supported in this browser.'); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find(v => v.lang.toLowerCase().startsWith(lang.toLowerCase()));
    if (match) utterance.voice = match;
    utterance.onerror = () => tell('This language voice is not available on this device. The text is still shown.');
    window.speechSynthesis.speak(utterance);
  }

  function deleteWord(id: string) {
    const item = saved.find(w => w.id === id);
    if (!item || !window.confirm(`Delete “${item.word}” from My Words?`)) return;
    setSaved(old => old.filter(w => w.id !== id));
    if (current?.id === id) setCurrent(null);
    tell('Word deleted.');
  }

  function beginReview() {
    setReviewIndex(0); setSessionWords([...dueWords]); setAnswer(''); setFeedback(''); setReviewMode('meaning'); setSection('revision');
  }

  const activeReview = sessionWords[reviewIndex];

  function submitReview() {
    if (!activeReview || !answer.trim()) { tell('Type an answer before checking.'); return; }
    const expected = reviewMode === 'usage' ? activeReview.example : activeReview.meaning;
    const tokens = normalize(answer).split(/\s+/).filter(t => t.length > 3);
    const expectedTokens = normalize(expected).split(/\s+/).filter(t => t.length > 3);
    const correct = reviewMode === 'voice'
      ? tokens.some(t => expectedTokens.includes(t)) || normalize(answer).includes(normalize(activeReview.word))
      : tokens.some(t => expectedTokens.includes(t)) || normalize(answer).includes(normalize(activeReview.word));
    const updated: SavedWord = {
      ...activeReview,
      reviews: activeReview.reviews + 1,
      correct: activeReview.correct + (correct ? 1 : 0),
      status: correct ? 'Remembered' : 'Needs Practice',
      reviewStage: correct ? Math.min(3, activeReview.reviewStage + 1) : 0,
      nextReviewAt: plusDays(new Date(), correct ? [1,3,7][Math.min(2, activeReview.reviewStage + 1)] : 1)
    };
    setSaved(old => old.map(w => w.id === activeReview.id ? updated : w));
    setSessionWords(old => old.map(w => w.id === activeReview.id ? updated : w));
    setFeedback(correct ? 'Good work! Your next revision has been scheduled.' : `Keep practising. A helpful meaning: ${activeReview.meaning}`);
  }

  function nextReview() {
    setReviewIndex(i => i + 1); setAnswer(''); setFeedback('');
  }

  function requestNotifications() {
    if (!('Notification' in window)) { tell('This browser does not support notifications. In-app reminders remain available.'); return; }
    Notification.requestPermission().then(result => tell(result === 'granted' ? 'Browser notifications are enabled while Wordora is open.' : 'Notifications were not enabled. You can still use the in-app due list.'));
  }

  function openWord(word: SavedWord) {
    setCurrent(word);
    setSection('home');
  }

  const navItems: { id: Section; label: string; icon: any }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'words', label: 'My Words', icon: BookOpen },
    { id: 'revision', label: 'Revision', icon: Brain },
    { id: 'progress', label: 'Progress', icon: Target }
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><AudioLines size={22}/></div><span>wordora<span className="brand-dot">.</span></span></div>
        <div className="side-caption">YOUR LEARNING SPACE</div>
        <nav className="side-nav">
          {navItems.map(({id,label,icon:Icon}) => <button key={id} className={`nav-item ${section===id?'active':''}`} onClick={() => { if (id === 'revision') { setSessionWords([...dueWords]); setReviewIndex(0); setFeedback(''); } setSection(id); }}><Icon size={18}/><span>{label}</span>{id==='revision' && dueWords.length>0 && <b className="nav-count">{dueWords.length}</b>}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="side-tip"><Sparkles size={16}/><p><b>Little by little.</b><br/>A few words remembered every day can make a big difference.</p></div>
          <button className="nav-item settings-link" onClick={() => setSettingsOpen(true)}><Settings size={18}/> Settings</button>
          <div className="sidebar-foot">Speak. Understand. Remember.</div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="mobile-brand"><div className="brand-mark"><AudioLines size={19}/></div><b>wordora<span className="brand-dot">.</span></b></div>
          <div className="breadcrumb">Your space <span>/</span> <b>{navItems.find(n=>n.id===section)?.label}</b></div>
          <div className="top-actions"><span className="streak"><Flame size={16}/>{saved.length ? 'Keep it going' : 'Start your streak'}</span><button className="icon-button" aria-label="Settings" onClick={() => setSettingsOpen(true)}><Settings size={18}/></button></div>
        </header>

        <div className="content-wrap">
          {section === 'home' && <section className="home-view">
            <div className="welcome-row"><div><div className="eyebrow">YOUR DAILY WORD SPACE</div><h1>Words open <span>worlds.</span></h1><p className="muted">Say a word. Understand it. Remember it for life.</p></div><div className="date-chip"><span className="live-dot"/>{new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long'})}</div></div>
            <div className="hero-card">
              <div className="hero-glow"/>
              <div className="hero-copy"><span className="pill-label"><Sparkles size={13}/> VOICE-FIRST LEARNING</span><h2>What word would you<br className="desktop-only"/> like to understand?</h2><p>Speak in English or Tamil, or type a word below. We’ll explain it simply and add it to your collection.</p></div>
              <button className={`mic-orb ${listening?'is-listening':''}`} onClick={startListening} aria-label={listening?'Stop listening':'Start voice input'}><span className="orb-ring ring-one"/><span className="orb-ring ring-two"/><span className="orb-core">{listening?<AudioLines size={32}/>:<Mic size={32}/>}</span></button>
              <div className="voice-state">{listening ? 'LISTENING — TAP MIC TO FINISH' : 'TAP THE MIC TO SPEAK'}</div>
              {transcript && <div className="transcript">{transcript}</div>}
              {listening && <button type="button" className="outline-button stop-listening" onClick={finishListening}><MicOff size={14}/> Stop listening</button>}
              <div className="voice-controls"><label><Languages size={14}/> Voice language <select value={inputLang} onChange={e=>setInputLang(e.target.value)}><option value="en-IN">English (India)</option><option value="ta-IN">தமிழ் (India)</option></select></label><span className="voice-note">Microphone permission may be required</span></div>
            </div>
            <div className="manual-entry"><div className="manual-icon"><Search size={18}/></div><form onSubmit={e=>{e.preventDefault();lookup(input);}}><input value={input} onChange={e=>setInput(e.target.value)} placeholder="Or type a word… e.g. resilient" aria-label="Type a word"/><button type="submit" disabled={!input.trim()}>Understand <ChevronRight size={16}/></button></form></div>
            <div className="quick-stats"><div className="mini-stat"><div className="stat-icon purple"><BookOpen size={17}/></div><div><b>{saved.length}</b><span>Words collected</span></div></div><div className="mini-stat"><div className="stat-icon orange"><Clock3 size={17}/></div><div><b>{dueWords.length}</b><span>Due to revise</span></div></div><div className="mini-stat"><div className="stat-icon green"><Trophy size={17}/></div><div><b>{remembered}</b><span>Remembered</span></div></div></div>
            {current && <div className="explanation-card">
              <div className="section-heading"><div><div className="eyebrow">YOUR WORD EXPLAINED</div><h2>{current.word}</h2></div><button className="icon-button" onClick={()=>setCurrent(null)} aria-label="Close explanation"><X size={18}/></button></div>
              <div className="pronunciation-row"><span className="pronunciation">{current.pronunciation ? `/${current.pronunciation}/` : 'Pronunciation available through device voice'}</span><button className="sound-button" onClick={()=>speak(current.word,'en-IN')}><Volume2 size={16}/> Hear word</button><span className="saved-tag"><Check size={13}/> Auto-saved</span></div>
              {current.partOfSpeech && <div className="panel-label" style={{marginBottom:12}}>PART OF SPEECH · {current.partOfSpeech}</div>}
              <div className="meaning-grid">{focusLang !== "tamil" && <div className="meaning-panel"><div className="panel-label">SIMPLE ENGLISH</div><p>{current.meaning}</p><button className="text-action" onClick={()=>speak(current.meaning,'en-IN')}><Volume2 size={14}/> Listen</button></div>}{focusLang !== "english" && <div className="meaning-panel tamil"><div className="panel-label">தமிழ் விளக்கம்</div><p>{current.tamil}</p><button className="text-action" onClick={()=>speak(current.tamil,'ta-IN')}><Volume2 size={14}/> கேளுங்கள்</button></div>}</div>
              <div className="example-box"><div className="panel-label">EXAMPLE · ENGLISH</div><p>“{current.example}”</p><button className="text-action" onClick={()=>speak(current.example,'en-IN')}><Volume2 size={14}/> Listen to example</button>{current.exampleTamil && <><div className="panel-label" style={{marginTop:14}}>உதாரணம் · தமிழ்</div><p>{current.exampleTamil}</p><button className="text-action" onClick={()=>speak(current.exampleTamil || '', 'ta-IN')}><Volume2 size={14}/> கேளுங்கள்</button></>}</div>
              {(current.synonyms?.length || current.antonyms?.length) ? <div className="next-review-line" style={{display:'block'}}>{current.synonyms?.length ? <div><b>Synonyms:</b> {current.synonyms.join(', ')}</div> : null}{current.antonyms?.length ? <div style={{marginTop:5}}><b>Antonyms:</b> {current.antonyms.join(', ')}</div> : null}</div> : null}
              <div className="next-review-line"><Clock3 size={15}/> First revision planned for {formatDate(current.nextReviewAt)}</div>
              <button
  className="text-action"
  onClick={() => deleteWord(current.id)}
>
  <Trash2 size={15} /> Delete this word
</button>
            </div>}
            <div className="bottom-grid"><div className="panel recent-panel"><div className="section-heading"><div><div className="eyebrow">KEEP GROWING</div><h3>Recently explored</h3></div><button className="text-action" onClick={()=>setSection('words')}>See all <ChevronRight size={15}/></button></div>{recentWords.length ? recentWords.map(w=><button className="recent-word" key={w.id} onClick={()=>openWord(w)}><span><b>{w.word}</b><small>{w.meaning}</small></span><ChevronRight size={16}/></button>) : <div className="empty-inline">Your first word is one tap away.</div>}</div><div className="panel revision-promo"><div className="promo-icon"><Brain size={20}/></div><div className="eyebrow">MAKE IT STICK</div><h3>Ready to remember?</h3><p>{dueWords.length ? `${dueWords.length} word${dueWords.length===1?' is':'s are'} ready for a quick revision.` : 'Your revision list will appear here when words are due.'}</p><button className="primary-button" onClick={beginReview} disabled={!dueWords.length}>Start revision <ChevronRight size={16}/></button></div></div>
          </section>}

          {section === 'words' && <section>
            <div className="page-heading"><div><div className="eyebrow">YOUR PERSONAL COLLECTION</div><h1>My <span>Words.</span></h1><p className="muted">Every word you explore is saved here automatically.</p></div><div className="collection-total"><b>{saved.length}</b><span>total words</span></div></div>
            <div className="list-toolbar"><div className="search-field"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search your words…"/></div><select className="filter-select" value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>Learning</option><option>Remembered</option><option>Needs Practice</option></select></div>
            <div className="word-list">{saved.filter(w=>(filter==='All'||w.status===filter)&&`${w.word} ${w.meaning} ${w.tamil}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>b.lastViewedAt.localeCompare(a.lastViewedAt)).map(w=><article className="word-row" key={w.id}><button className="word-main" onClick={()=>openWord(w)}><span className="word-letter">{w.word[0].toUpperCase()}</span><span className="word-description"><b>{w.word}</b><small>{w.meaning}</small><em>தமிழ்: {w.tamil}</em></span></button><div className="word-meta"><span className={`status status-${w.status.toLowerCase().replace(' ','-')}`}>{w.status}</span><small>Next: {formatDate(w.nextReviewAt)}</small></div><button className="icon-button delete-button" onClick={()=>deleteWord(w.id)} aria-label={`Delete ${w.word}`}><Trash2 size={16}/></button></article>)}
              {!saved.length && <div className="empty-state"><BookOpen size={30}/><h3>Your word collection starts here</h3><p>Explore a word on the Home page. It will be saved here automatically.</p><button className="primary-button" onClick={()=>setSection('home')}>Explore a word</button></div>}
              {!!saved.length && !saved.some(w=>(filter==='All'||w.status===filter)&&`${w.word} ${w.meaning} ${w.tamil}`.toLowerCase().includes(query.toLowerCase())) && <div className="empty-state"><Search size={28}/><h3>No matching words</h3><p>Try a different search or filter.</p></div>}
            </div>
          </section>}

          {section === 'revision' && <section>
            <div className="page-heading"><div><div className="eyebrow">SPACED REPETITION</div><h1>Make it <span>stay.</span></h1><p className="muted">A little recall today makes tomorrow easier.</p></div><div className="collection-total"><b>{dueWords.length}</b><span>due today</span></div></div>
            {!activeReview ? <div className="empty-state large-empty"><div className="success-orb"><Check size={30}/></div><h2>{saved.length ? 'You’re all caught up!' : 'Your revision journey starts with a word.'}</h2><p>{saved.length ? 'No words are due right now. Come back when your next revision is scheduled.' : 'Explore a word on Home and it will appear here for revision.'}</p><button className="primary-button" onClick={()=>setSection('home')}>Go to Home</button></div> :
              <div className="revision-card"><div className="revision-top"><span className="pill-label"><Brain size={14}/> ACTIVE RECALL</span><span className="review-counter">{Math.min(reviewIndex+1,sessionWords.length)} / {sessionWords.length}</span></div><div className="review-progress"><span style={{width:`${Math.min(100,(reviewIndex+1)/sessionWords.length*100)}%`}}/></div><div className="review-mode-tabs"><button className={reviewMode==='meaning'?'selected':''} onClick={()=>{setReviewMode('meaning');setAnswer('');setFeedback('');}}>Meaning</button><button className={reviewMode==='usage'?'selected':''} onClick={()=>{setReviewMode('usage');setAnswer('');setFeedback('');}}>Usage</button><button className={reviewMode==='voice'?'selected':''} onClick={()=>{setReviewMode('voice');setAnswer('');setFeedback('');}}>Voice practice</button></div><div className="review-question"><div className="eyebrow">WHAT DOES THIS WORD MEAN?</div><h2>{activeReview.word}</h2><p>Try to remember before checking the answer.</p><button className="sound-button" onClick={()=>speak(activeReview.word,'en-IN')}><Volume2 size={15}/> Hear pronunciation</button></div><form className="answer-form" onSubmit={e=>{e.preventDefault();submitReview();}}><label htmlFor="review-answer">{reviewMode==='usage'?'Write a sentence using this word':reviewMode==='voice'?'Speak your answer (or type it below)':'Write the meaning in your own words'}</label>{reviewMode==='voice' && <button type="button" className="outline-button" onClick={()=>{const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Speech){tell('Voice recognition is unavailable. Please type your answer.');return;}const r=new Speech();r.lang=inputLang;r.onresult=(e:any)=>setAnswer(e.results[0][0].transcript);r.onerror=()=>tell('Could not hear that. Please type your answer.');r.start();}}><Mic size={15}/> Speak answer</button>}<textarea id="review-answer" value={answer} onChange={e=>setAnswer(e.target.value)} placeholder="Type what you remember…"/><button className="primary-button" type="submit" disabled={!answer.trim()||!!feedback}>Check my answer <ChevronRight size={16}/></button></form>{feedback && <div className="feedback-box"><p>{feedback}</p><div className="answer-reveal"><b>Meaning:</b> {activeReview.meaning}<br/><b>தமிழ்:</b> {activeReview.tamil}</div><button className="primary-button" onClick={()=>{if(reviewIndex+1<sessionWords.length)nextReview();else {setReviewIndex(sessionWords.length);setAnswer('');setFeedback('');}}}>{reviewIndex+1<sessionWords.length?'Next word':'Finish session'} <ChevronRight size={16}/></button></div>}</div>}
          </section>}

          {section === 'progress' && <section>
            <div className="page-heading"><div><div className="eyebrow">YOUR LEARNING JOURNEY</div><h1>Look how far <span>you’ve come.</span></h1><p className="muted">Your progress is calculated from your saved words and revision sessions.</p></div></div>
            <div className="progress-cards"><div className="progress-card"><div className="stat-icon purple"><BookOpen size={18}/></div><b>{saved.length}</b><span>Total words</span></div><div className="progress-card"><div className="stat-icon green"><Trophy size={18}/></div><b>{remembered}</b><span>Remembered</span></div><div className="progress-card"><div className="stat-icon orange"><Target size={18}/></div><b>{needsPractice}</b><span>Needs practice</span></div><div className="progress-card"><div className="stat-icon blue"><Brain size={18}/></div><b>{accuracy}%</b><span>Recall accuracy</span></div></div>
            <div className="panel progress-panel"><div className="section-heading"><div><div className="eyebrow">LAST 7 DAYS</div><h3>Your learning activity</h3></div><span className="activity-caption">Words added</span></div><div className="activity-chart">{Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-(6-i));const count=saved.filter(w=>{const a=new Date(w.addedAt);return a.getFullYear()===d.getFullYear()&&a.getMonth()===d.getMonth()&&a.getDate()===d.getDate();}).length;return <div className="chart-day" key={i}><div className="bar-track"><div className="bar-fill" style={{height:`${count?Math.max(12,Math.min(100,count*25)):3}%`}}/></div><b>{count}</b><small>{d.toLocaleDateString('en-IN',{weekday:'short'}).slice(0,2)}</small></div>;})}</div></div>
            <div className="panel milestones"><div className="section-heading"><div><div className="eyebrow">YOUR MILESTONES</div><h3>Small wins matter</h3></div><Flame size={19}/></div><div className="milestone-row"><div className="milestone-icon"><BookOpen size={17}/></div><div><b>First word</b><small>{saved.length>=1?'Unlocked — your learning has begun.':'Explore your first word to unlock this.'}</small></div><span>{saved.length>=1?'✓':'—'}</span></div><div className="milestone-row"><div className="milestone-icon"><Target size={17}/></div><div><b>Five words</b><small>{saved.length>=5?'Unlocked — five words collected.':`${saved.length}/5 words collected`}</small></div><span>{saved.length>=5?'✓':'—'}</span></div><div className="milestone-row"><div className="milestone-icon"><Trophy size={17}/></div><div><b>First remembered word</b><small>{remembered>=1?'Unlocked — you recalled a word.':'Complete a revision correctly to unlock this.'}</small></div><span>{remembered>=1?'✓':'—'}</span></div></div>
          </section>}
        </div>
        <footer className="footer"><span>wordora<span className="brand-dot">.</span></span><span>Built for curious minds · Speak. Understand. Remember.</span></footer>
      </main>

      <nav className="mobile-nav">{navItems.map(({id,label,icon:Icon})=><button key={id} className={section===id?'active':''} onClick={()=>{if(id==='revision'){setSessionWords([...dueWords]);setReviewIndex(0);setFeedback('');}setSection(id);}}><Icon size={19}/><span>{label}</span>{id==='revision'&&dueWords.length>0&&<i/>}</button>)}</nav>

      {showConfirm && <div className="modal-backdrop"><div className="confirm-modal"><button className="modal-close" onClick={()=>setShowConfirm(false)}><X size={18}/></button><div className="modal-icon"><Headphones size={21}/></div><div className="eyebrow">DID WE HEAR YOU RIGHT?</div><h2>{pendingText}</h2><p>Check the recognised text before Wordora looks up and saves a word.</p><input value={pendingText} onChange={e=>setPendingText(e.target.value)}/><div className="modal-actions"><button className="outline-button" onClick={()=>{setShowConfirm(false);startListening();}}><Mic size={15}/> Try again</button><button className="primary-button" onClick={()=>{setShowConfirm(false);lookup(pendingText);}}>Understand <ChevronRight size={16}/></button></div></div></div>}

      {settingsOpen && <div className="modal-backdrop"><div className="settings-modal"><button className="modal-close" onClick={()=>setSettingsOpen(false)}><X size={18}/></button><div className="eyebrow">MAKE WORDORA YOURS</div><h2>Settings</h2><p className="muted">Choose how you want to learn.</p><div className="setting-row"><div><b>Voice input language</b><small>Language Wordora listens for</small></div><select value={inputLang} onChange={e=>setInputLang(e.target.value)}><option value="en-IN">English (India)</option><option value="ta-IN">தமிழ் (India)</option></select></div><div className="setting-row"><div><b>Explanation display</b><small>Choose the explanation you prefer</small></div><select value={focusLang} onChange={e=>setFocusLang(e.target.value)}><option value="both">English + Tamil</option><option value="tamil">Tamil focus</option><option value="english">English only</option></select></div><div className="setting-row"><div><b>In-app reminders</b><small>Show words when they are due</small></div><button className={`toggle ${reminders?'on':''}`} onClick={()=>setReminders(v=>!v)}><span/></button></div><div className="setting-row"><div><b>Browser notifications</b><small>May appear only while the app/browser is active</small></div><button className="outline-button" onClick={requestNotifications}>Enable</button></div><div className="coming-soon"><Languages size={16}/><span><b>More Indian languages</b><small>Hindi, Telugu, Malayalam, Kannada, Bengali and Marathi — Coming soon – We're working on it!</small></span></div><button className="primary-button full-button" onClick={()=>setSettingsOpen(false)}>Save settings <Check size={16}/></button></div></div>}

      {notice && <div className="toast"><Check size={16}/>{notice}</div>}
    </div>
  );
}
