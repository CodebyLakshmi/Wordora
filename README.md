# Wordora — Speak. Understand. Remember.

Wordora is a voice-first English–Tamil vocabulary learning prototype. Users can type or speak a word, receive simple explanations in English and Tamil, see examples in both languages, and automatically save words for later revision.

https://wordora-livid.vercel.app/

## Features
- English and Tamil explanations, examples in both languages, pronunciation playback.
- English/Tamil voice input using the browser Web Speech API (browser/device support varies).
- Tanglish aliases for common Tamil words, with typed input as a fallback.
- Automatic saving, searchable My Words, revision scheduling and progress tracking.
- Responsive desktop and mobile interface.
- Optional Gemini AI meaning engine, with public dictionary and translation fallbacks.
- Starts without an API key; AI is optional.

## Run with Docker (recommended for the hackathon)
Requires Docker Desktop.

```bash
docker compose up --build
```

Open http://localhost:3000. The main screen starts without any API key. To enable Gemini, copy `.env.example` to `.env`, add your own `GEMINI_API_KEY` locally, then restart the container:

```bash
docker compose up --build -d
```

Never commit `.env` or expose your API key in frontend code. `.env` is ignored by Git.

## Run locally without Docker
Requires Node.js 20 or newer.

```bash
npm install
```

Start the meaning API in one terminal:

```bash
npm run server:dev
```

Start the frontend in a second terminal:

```bash
npm run dev
```

Open http://localhost:3000. The Vite development server forwards `/api` requests to the local meaning API on port 3001. The app still renders if the meaning API is not running; the client-side dictionary fallback may still work.

To enable Gemini locally, set `GEMINI_API_KEY` in the environment before starting `npm run server:dev`, or use a local `.env` loader of your choice. Do not put the key in `src/`.

## Meaning engine and fallback behaviour
1. If configured, Gemini generates a structured bilingual explanation, example sentences, part of speech and related words.
2. If Gemini is not configured or unavailable, the backend tries Free Dictionary API (`dictionaryapi.dev`) and MyMemory translation.
3. If the online services cannot verify a meaning, Wordora shows an error instead of fabricating a definition.
4. Successfully looked-up words are saved in the browser's LocalStorage. Previously saved words remain available on that device.

Free services have quotas and can change availability. The fallback is not unlimited or guaranteed to cover every Tamil word. AI responses can also be imperfect; users should check important meanings against trusted references.

## Hackathon compliance
- Docker Compose exposes port 3000 and starts the actual Wordora UI.
- No secret is required for startup or the main screen.
- `.env.example` documents optional environment variables.
- Keep the GitHub repository public and do not commit `.env`.

## Tech stack
React, TypeScript, Vite, Node.js built-in HTTP server, Web Speech API, Gemini REST API (optional), Free Dictionary API, MyMemory, LocalStorage and Docker Compose.
