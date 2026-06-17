# Focus Reader (web)

A distraction-free, browser-based PDF reader — a web reimagining of the Focus Reader
desktop app, built to run entirely on **Vercel**.

## Features

- **Open any PDF** — drag & drop or file picker. Files are read locally in your browser; nothing is uploaded.
- **Dark mode** — toggleable; inverts the rendered page (invert + hue-rotate) for comfortable night reading.
- **Zoom in / out** — 50%–300%.
- **Read aloud (bring your own key)** — paste your own OpenAI API key, pick a voice, and have the current page read to you using OpenAI's text-to-speech.

## Privacy / keys

This app stores **no secrets server-side**. The read-aloud feature uses a
*bring-your-own-key* model:

- Your OpenAI key is entered in the browser and kept only in `localStorage`.
- It is sent to a thin serverless route (`/api/tts`) **only** to forward the request to OpenAI, and is never logged or persisted.
- No Deepgram / Azure / any other provider keys exist in this repo.

## Tech

- Next.js 16 (App Router) + TypeScript + Tailwind
- `pdfjs-dist` for client-side rendering
- Edge route handler proxying OpenAI `audio/speech`

## Develop

```bash
npm install
npm run dev
```

## Deploy

Deploys as a standard Next.js project on Vercel — no environment variables required.
