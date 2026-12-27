NOONARI AI — ONLINE STARTER (Build 2.0)
========================================

This build contains a mobile-friendly PWA and a secure server-side API gateway.
It is NOT yet a signed Android APK, and it is NOT already connected to your accounts.
You must create provider API keys and deploy this server. No API key is included.

WHAT WORKS
- Mobile chat UI, local chat history, settings, prompt shortcuts.
- POST /api/chat endpoint.
- Server-side provider fallback: Gemini -> Groq -> OpenRouter.
- API keys stay on the server in environment variables, not in the phone app.
- Basic per-IP rate limit and request-size checks.
- Static files served by the same Node server; service worker does not cache chat requests.

REQUIREMENTS
- Node.js 20 or newer on a hosting service that supports long-running Node apps.
- HTTPS domain for PWA install.
- Your own API keys. Free tiers are limited and may change.

SET UP PROVIDERS (FREE TIER SUBJECT TO AVAILABILITY)
1) Gemini: https://aistudio.google.com/apikey
   Current starter model default: gemini-3.8-flash.
   Check your account's free-tier eligibility and model quota in AI Studio.
2) Groq: https://console.groq.com/keys
   Default model: openai/gpt-oss-20b. Check exact free-plan limits in Groq Console.
3) OpenRouter: https://openrouter.ai/settings/keys
   Default model router: openrouter/free. This selects an available free model.
   Free-model quotas are rate-limited; the model pool can change.

DEPLOY
1. Upload/extract this folder to a Node.js host (not static-only hosting).
2. In the host dashboard, set environment variables from .env.example.
3. Add at least one key. For reliability, configure two or three providers.
4. Start command: node server.js
5. Open the HTTPS URL on Android Chrome.
6. Chrome menu > Install app / Add to Home screen.

LOCAL TEST (computer/server shell)
- Copy .env.example to .env and set keys as environment variables in your shell/host.
- The included server does not automatically read .env files. On a host, set environment variables in its dashboard.
- Run: node server.js
- Open http://localhost:3000

SECURITY / PUBLIC LAUNCH CHECKLIST
- Do not publish provider keys in the ZIP, frontend, Git repo, or APK.
- Add stronger abuse controls, CAPTCHA / account quotas, logging without storing sensitive prompts, and a privacy policy before public launch.
- Add content moderation and a way to report abuse.
- Set provider usage alerts/limits where available.
- Free plans are not guaranteed for commercial/public high-volume use; read each provider's terms.
- Gemini free-tier prompts may be used to improve provider products; avoid sending passwords, private documents, health data, or other sensitive information.
- This starter rate limiter is in-memory and per server instance; it is not enough against a determined public attack.
- A free tier can stop, change quota, or return 429/403 depending on account, country, model and demand. Provider fallback only works if another key is configured.

ANDROID NOTE
This is an installable PWA, not a native APK. It can be installed from Chrome after HTTPS deployment.
A signed APK can be made later using Capacitor or a native Android project, but the API server is still required.

FILES
- index.html: mobile UI
- server.js: secure API proxy and static server
- .env.example: environment variable template (no secrets)
- manifest.webmanifest: install metadata
- sw.js: offline shell cache
