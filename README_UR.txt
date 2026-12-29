NOONARI AI — BUILD 2.2 (ANDROID 7.0–17 APK + FREE CREATOR STUDIO + SECURE BACKEND)
===================================================================================
Tagline: Har Insaan Ke Liye AI

WHAT IS NEW IN BUILD 2.2
- Free Creator Studio (YouTube Automation, Shorts, TikTok, Reels): 8 one-tap AI video generators + 17 verified free apps/websites directory with honest limit notes and share button
- Default language for fresh installs set to Urdu (اردو), with Saraiki, Roman Urdu, and English switcher
- Native Android app (Android 7.0 / API 24 se Android 16 & Android 17 / API 37 tak)
- Predictive Back support (Android 16 & 17), mandatory edge-to-edge insets, adaptive large screens, aur background-audio cleanup
- 4 Zabanain: Urdu (اردو), Roman Urdu, Saraiki (سرائیکی), aur English (RTL support ke sath)
- Voice Input (mic se bolein) + Hands-free Voice Chat (awaz mein sawal jawab)
- PDF, Text Documents (TXT/MD/CSV/JSON/HTML), aur Images ki madad (Gemini API ke zariye)
- Multiple Chat History (search, new chat, delete, share/export)
- Dark / Light / Auto themes
- Bug fixes: v1 mein chat history ke bot messages API ko nahi jate thay aur error text mein "\n\n" literal dikhta tha — dono theek kar diye gaye hain.
- GitHub Actions workflow (.github/workflows/android-build.yml) — bina PC ke sirf phone par APK build karein!

SECURITY RULE (BOHAT AHEM)
- API key (GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY) KABHI bhi Android APK, index.html, ya GitHub mein na dalein.
- API keys sirf apne hosted backend server (Render / Railway / Fly.io) ke Environment Variables mein rakhein.

SIRF ANDROID PHONE PAR SETUP (ASAAAN STEPS)
1. Backend deploy karein:
   - Phone Chrome mein Render.com ya Railway.app open karein aur GitHub se connect karein.
   - Repo "Noonari-AI" select karein. Start command: node server.js
   - Environment Variables mein GEMINI_API_KEY add karein (https://aistudio.google.com/apikey se lein).
   - Optional: GROQ_API_KEY aur OPENROUTER_API_KEY bhi add kar sakte hain backup ke liye.
   - Apna HTTPS URL copy karein (e.g. https://noonari-ai-backend.onrender.com).

2. Android APK download / build karein:
   - GitHub repo → Actions → "Build Noonari AI Android APK" → "Run workflow".
   - Green check (✅) aane par Artifacts se "Noonari-AI-debug-apk" download karein.
   - ZIP extract karein aur APK install karein.
   - App open kar ke Settings (⚙) mein apna HTTPS Backend URL dalein aur "Connection Check" dabayein.

3. Signed Release APK (Google Play ya public sharing ke liye):
   - README.md mein "Build a Signed Release APK" section dekhein.
   - GitHub Secrets mein KEYSTORE_BASE64, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD add karne se GitHub khud signed release APK bana dega.

FILES
- index.html: Mobile UI (PWA + Android app dono ke liye)
- server.js: Zero-dependency secure backend API gateway (Gemini -> Groq -> Cloudflare -> Z.ai -> OpenRouter -> NVIDIA -> Cohere -> Hugging Face)
- .env.example: Environment variables template (no secrets)
- android/: Native Android Java project (minSdk 24, targetSdk 35)
- scripts/sync-web-assets.js: Web files ko Android assets mein copy karne ka script
- tests/server.test.js: Automated tests (npm test)
- .github/workflows/android-build.yml: Cloud APK builder
- Dockerfile, render.yaml: Cloud backend deployment configs
- manifest.webmanifest, sw.js, icon.svg: PWA aur app icon
