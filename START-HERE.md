# START HERE — Wordora

## Fastest way to see the app
1. Extract this ZIP.
2. Open the extracted `wordora-ready` folder in VS Code.
3. Open a terminal in that folder.
4. Install dependencies: `npm install`.
5. Start the API in terminal 1: `npm run server:dev`.
6. Start the UI in terminal 2: `npm run dev`.
7. Open http://localhost:3000.

For the hackathon's one-command environment, install Docker Desktop and run `docker compose up --build`, then open http://localhost:3000.

## AI key is optional
The app starts without a Gemini key. To enable AI-generated explanations, create a local `.env` file from `.env.example` and add `GEMINI_API_KEY=your_key_here`. Never share the key in chat, commit it to GitHub, or put it in frontend source code. Without a key, the backend tries free dictionary and translation services.

## If your computer has low storage
Do not repeatedly run `npm install` if Windows reports `ENOSPC`. The project source ZIP itself does not need dependencies to be viewed or inspected. Run it later on a computer with enough free space or use Docker on a machine with adequate storage.

See README.md for details and limitations.
