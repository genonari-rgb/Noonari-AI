# Noonari AI

**Har Insaan Ke Liye AI**

Noonari AI is a complete Android AI chatbot app (**Android 7.0+**) paired with a progressive web app (PWA) and a zero-dependency **secure Node.js backend API gateway**.

## Features

- **4 Languages with RTL Support**: Urdu (`اردو`), Roman Urdu, Saraiki (`سرائیکی`), and English — with automatic right-to-left layout and Nastaliq-friendly typography.
- **Android 7.0 to Android 17 Compatible**: Native lightweight Android shell (`minSdk 24`, `compileSdk 37`, `targetSdk 37`) with Predictive Back (`OnBackInvokedCallback`), edge-to-edge safe insets, adaptive large-screen layouts, and Android 17 background-audio/security compliance.
- **Gemini AI + Optional Fallback**: Uses `gemini-3.8-flash` on the server by default, with automatic fallback to any other free-tier provider you add a key for: Groq, Cloudflare Workers AI, Z.ai, OpenRouter, NVIDIA, Cohere and Hugging Face (see `.env.example`). Free tiers have limits, and some (including Gemini's) may use prompts to improve their products.
- **Voice Input & Hands-Free Voice Chat**: Native Android `SpeechRecognizer` (with system dialog fallback) and `TextToSpeech` voice reply loop.
- **PDF & Document Assistance**: Pick PDFs, TXT, MD, CSV, JSON, HTML, and images (JPG/PNG/WEBP) using Android's Storage Access Framework (`PdfRenderer` page count + image compression + Gemini multimodal PDF/vision understanding).
- **Free Creator Studio (YouTube Automation & TikTok)**: Built-in 1-tap AI generators (scripts, SEO titles/hashtags, thumbnail & image prompts, viral hooks, voiceover scripts, 30-day growth plans) plus a searchable directory of 17 genuinely free video editing, AI image/video, stock footage, music, audio cleanup, and trend tools with honest free-tier/limit notes.
- **Chat History**: Multiple saved conversations stored locally on the device, with search, New Chat, Delete, Clear, and Share/Export.
- **Dark / Light / Auto Themes**: Synced to Android status and navigation bars.
- **Security First**: API keys **never** live inside the Android APK or browser JS. Every AI call goes through `server.js` over HTTPS.

## Repository Layout

- `index.html`, `sw.js`, `manifest.webmanifest`, `icon.svg` — Shared mobile-first UI (used by both the PWA and the Android APK).
- `server.js` — Zero-dependency Node.js 20+ secure API gateway (`/api/health`, `/api/chat`, `/api/document`).
- `android/` — Pure Android SDK Java app (`MainActivity.java`, `VoiceHelper.java`, `DocumentHelper.java`).
- `scripts/sync-web-assets.js` — Syncs root web UI into `android/app/src/main/assets/`.
- `tests/server.test.js` — Automated backend, security, and UI sync tests (`npm test`).
- `.github/workflows/android-build.yml` — Automated cloud APK builder for Android-only users.
- `.env.example` — Backend environment variable template (no secrets).
- `Dockerfile`, `render.yaml` — Easy cloud backend deployment configs.

## Quick Start (Backend)

1. Copy `.env.example` to `.env` (or configure environment variables in Render / Railway / Fly.io):
   - `GEMINI_API_KEY` (get from https://aistudio.google.com/apikey)
   - Optional: `GROQ_API_KEY`, `OPENROUTER_API_KEY`
2. Start:
   ```bash
   npm start
   ```
3. Run tests:
   ```bash
   npm test
   ```

## Phone-Only Guide: Build & Sign APK Using GitHub

You do **not** need a laptop or PC!

### 1. Deploy Your Secure Backend (Free/Starter)
1. Sign up on **Render.com** or **Railway.app** in Chrome on your phone.
2. Connect your GitHub repo `genonari-rgb/Noonari-AI`.
3. Render automatically reads `render.yaml` (or set Start Command: `node server.js`).
4. Add `GEMINI_API_KEY` in Environment Variables (never commit it to GitHub!).
5. Copy your new HTTPS URL (for example `https://noonari-ai-backend.onrender.com`).

### 2. Build an Installable APK on GitHub Actions
1. Open your GitHub repo in Chrome on your phone.
2. Tap the **Actions** tab → **Build Noonari AI Android APK**.
3. Tap **Run workflow** (optionally paste your HTTPS backend URL so the APK knows it by default — never paste an API key!).
4. Wait ~2–3 minutes until it shows a green check mark ✅.
5. Scroll to **Artifacts**, tap **Noonari-AI-debug-apk** to download the `.zip`.
6. Extract the `.zip` in your phone's Files app and tap the `.apk` to install (allow "Install unknown apps" for Files if Android asks).

### 3. Build a Signed Release APK (For Sharing / Play Store)
To sign your APK securely without a PC:
- Generate a `.jks` keystore once using Termux (`pkg install openjdk-17`) or Android Studio:
  ```bash
  keytool -genkeypair -v -keystore noonari-release.jks -alias noonari -keyalg RSA -keysize 2048 -validity 10000
  ```
- Convert it to base64:
  ```bash
  base64 -w 0 noonari-release.jks
  ```
- In GitHub → **Settings → Secrets and variables → Actions**, add:
  - `KEYSTORE_BASE64`
  - `KEYSTORE_PASSWORD`
  - `KEY_ALIAS` (e.g. `noonari`)
  - `KEY_PASSWORD`
- Re-run **Build Noonari AI Android APK** and download **Noonari-AI-release-signed-apk**!

> Keep your `.jks` file and passwords backed up safely. Never commit them to GitHub.

## Local Build (If You Have a PC)

```bash
npm run sync-assets
npm test
cd android
gradle assembleDebug      # Debug APK
gradle assembleRelease    # Release APK (uses NOONARI_KEYSTORE_* env vars)
```

## Security Checklist

- Never hardcode AI provider API keys in `index.html`, `android/`, or GitHub commits.
- Always use HTTPS for the backend URL.
- Optionally set `APP_ACCESS_TOKEN` on the server if you want private access control.
- For high-traffic public launch, add account authentication, persistent rate limiting (e.g., Redis/Cloudflare), abuse reporting, and a privacy policy.