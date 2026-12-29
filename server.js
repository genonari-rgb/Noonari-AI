// Noonari AI secure API gateway — Node.js 20+, zero npm dependencies
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Optionally load local .env file for local development (never overrides host env vars)
function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  } catch {
    // Ignore unreadable .env file
  }
}

loadDotEnv();

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const APP_URL = process.env.APP_URL || 'https://noonari.app';

// Official providers with a free tier and an OpenAI-compatible API, in fallback order (fastest first).
// A provider is used only when its key (and account ID, for Cloudflare) is set.
const CF_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const COMPATIBLE_PROVIDERS = [
  {
    id: 'groq',
    name: 'Groq',
    key: process.env.GROQ_API_KEY,
    url: 'https://api.groq.com/openai/v1/chat/completions',
    model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    key: CF_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN,
    url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(CF_ACCOUNT_ID)}/ai/v1/chat/completions`,
    model: process.env.CLOUDFLARE_MODEL || '@cf/openai/gpt-oss-20b',
  },
  {
    id: 'zai',
    name: 'Z.ai',
    key: process.env.ZAI_API_KEY,
    url: 'https://api.z.ai/api/paas/v4/chat/completions',
    model: process.env.ZAI_MODEL || 'glm-4.7-flash',
    body: { thinking: { type: 'disabled' } },
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    key: process.env.OPENROUTER_API_KEY,
    url: 'https://openrouter.ai/api/v1/chat/completions',
    model: process.env.OPENROUTER_MODEL || 'openrouter/free',
    headers: { 'HTTP-Referer': APP_URL, 'X-Title': 'Noonari AI' },
  },
  {
    id: 'nvidia',
    name: 'NVIDIA',
    key: process.env.NVIDIA_API_KEY,
    url: 'https://integrate.api.nvidia.com/v1/chat/completions',
    model: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b',
  },
  {
    id: 'cohere',
    name: 'Cohere',
    key: process.env.COHERE_API_KEY,
    url: 'https://api.cohere.ai/compatibility/v1/chat/completions',
    model: process.env.COHERE_MODEL || 'command-a-03-2025',
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    key: process.env.HF_TOKEN,
    url: 'https://router.huggingface.co/v1/chat/completions',
    model: process.env.HF_MODEL || 'openai/gpt-oss-20b',
  },
];
const PROVIDER_TIMEOUT_MS = 25000;
const TOTAL_TIMEOUT_MS = 55000;

function configuredProviders() {
  return {
    gemini: Boolean(GEMINI_KEY),
    ...Object.fromEntries(COMPATIBLE_PROVIDERS.map((p) => [p.id, Boolean(p.key)])),
  };
}

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean);
const TRUST_PROXY = process.env.TRUST_PROXY === 'true';
const APP_ACCESS_TOKEN = process.env.APP_ACCESS_TOKEN || '';
const RATE_LIMIT_MAX = Math.max(1, Number(process.env.RATE_LIMIT_MAX || 20));
const RATE_LIMIT_WINDOW_MS = Math.max(10000, Number(process.env.RATE_LIMIT_WINDOW_MS || 60000));
const MAX_TEXT_BODY_BYTES = 200 * 1024; // 200 KB for text-only chat
const MAX_DOC_BODY_BYTES = 12 * 1024 * 1024; // 12 MB JSON for base64 PDF/image attachments
const MAX_DOC_TEXT_CHARS = 60000;
const ALLOWED_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'text/html',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const BASE_SYSTEM = [
  'You are Noonari AI ("Har Insaan Ke Liye AI"), a helpful, warm, respectful assistant for everyone.',
  'Reply in the language the user uses, including Urdu (اردو), Roman Urdu, Saraiki (سرائیکی), or English.',
  'Be clear, practical, honest about uncertainty, and break difficult tasks into simple step-by-step actions.',
  'When helping with documents, PDFs, or images, ground your answer strictly in the provided content and mention clearly if text is unclear or missing.',
  'Never claim to have performed external actions you did not perform.',
].join(' ');

const LANGUAGE_HINTS = {
  ur: 'Preferred reply language: Urdu (اردو) in Nastaliq/Arabic script. Write naturally and clearly in Urdu.',
  'roman-ur': 'Preferred reply language: Roman Urdu (Urdu written in English letters). Keep it simple, friendly, and easy to read on a phone.',
  skr: 'Preferred reply language: Saraiki (سرائیکی) in Arabic/Shahmukhi script (or Roman Saraiki if the user writes in Roman Saraiki). Use natural Saraiki vocabulary and respectful tone.',
  en: 'Preferred reply language: English. Keep it clear, concise, and helpful.',
};

const CREATOR_HINT = [
  'Creator Studio Mode: You are helping a beginner or low-income creator make original YouTube, YouTube Shorts, TikTok, or Instagram Reels videos using only free phone-friendly tools.',
  'Always provide practical, step-by-step output ready to copy and record (clear hook, scene-by-scene visual cues for free Pexels/Pixabay stock footage or free AI images, natural voiceover script, title/description/hashtags when relevant, and a respectful call-to-action).',
  'Remind creators honestly that copied/repetitive mass-produced AI videos can lose monetization, so encourage adding their own voice, local insight, or original editing. Never guarantee income or fake earnings.',
].join(' ');

function buildSystemInstruction(language, mode) {
  const parts = [BASE_SYSTEM];
  if (mode === 'creator') parts.push(CREATOR_HINT);
  const hint = language && LANGUAGE_HINTS[language];
  if (hint) parts.push(hint);
  return parts.join('\n\n');
}

const buckets = new Map();
function pruneBuckets(now) {
  if (buckets.size < 200) return;
  for (const [ip, b] of buckets.entries()) {
    if (now - b.t > RATE_LIMIT_WINDOW_MS * 2) buckets.delete(ip);
  }
}

function rateLimit(ip, max = RATE_LIMIT_MAX) {
  const now = Date.now();
  pruneBuckets(now);
  const b = buckets.get(ip) || { n: 0, t: now };
  if (now - b.t > RATE_LIMIT_WINDOW_MS) {
    b.n = 0;
    b.t = now;
  }
  b.n++;
  buckets.set(ip, b);
  return b.n <= max;
}

function getClientIp(req) {
  if (TRUST_PROXY) {
    // Railway sets X-Real-IP itself; the first X-Forwarded-For entry can be forged by the caller.
    if (process.env.RAILWAY_ENVIRONMENT_ID && req.headers['x-real-ip']) {
      return String(req.headers['x-real-ip']).trim();
    }
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim();
    }
  }
  return req.socket.remoteAddress || 'unknown';
}

function corsHeaders(req) {
  const origin = req.headers.origin;
  let allowOrigin = '';
  if (ALLOWED_ORIGINS.includes('*')) {
    allowOrigin = origin || '*';
  } else if (origin && ALLOWED_ORIGINS.includes(origin)) {
    allowOrigin = origin;
  }
  const headers = {
    'Access-Control-Allow-Methods': 'GET,POST,HEAD,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Noonari-Token',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (allowOrigin) headers['Access-Control-Allow-Origin'] = allowOrigin;
  return headers;
}

function send(req, res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...corsHeaders(req),
  });
  res.end(JSON.stringify(obj));
}

function checkAppToken(req) {
  if (!APP_ACCESS_TOKEN) return true;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : (req.headers['x-noonari-token'] || '');
  const given = Buffer.from(String(token));
  const expected = Buffer.from(APP_ACCESS_TOKEN);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

function readBody(req, maxBytes = MAX_DOC_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > maxBytes) {
      const err = new Error('File ya message bohat bara hai. Chhoti file (8 MB se kam) chunein.');
      err.status = 413;
      return reject(err);
    }
    const chunks = [];
    let total = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      total += chunk.length;
      if (total > maxBytes) {
        failed = true;
        const err = new Error('File ya message bohat bara hai. Chhoti file (8 MB se kam) chunein.');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw || '{}'));
      } catch {
        const err = new Error('Invalid JSON');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', (err) => {
      if (!failed) reject(err);
    });
  });
}

async function fetchJson(url, opts, timeoutMs = PROVIDER_TIMEOUT_MS) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const raw = await r.text();
    let j;
    try {
      j = JSON.parse(raw);
    } catch {
      j = {};
    }
    if (!r.ok) {
      const e = new Error(j.error?.message || j.message || `Provider HTTP ${r.status}`);
      e.status = r.status;
      throw e;
    }
    return j;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeAttachment(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || 'document').replace(/[\r\n]/g, ' ').slice(0, 140);
  const mimeType = String(raw.mimeType || '').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_ATTACHMENT_MIMES.has(mimeType)) {
    const err = new Error(`Yeh file type support nahi hai: ${mimeType || 'unknown'}. PDF, TXT, MD, CSV, JSON, HTML, JPG, PNG ya WEBP chunein.`);
    err.status = 400;
    throw err;
  }
  const text = typeof raw.text === 'string' ? raw.text.slice(0, MAX_DOC_TEXT_CHARS) : '';
  const data = typeof raw.data === 'string' ? raw.data.replace(/\s+/g, '') : '';
  if (data) {
    if (!/^[A-Za-z0-9+/=]+$/.test(data)) {
      const err = new Error('Attachment data durust nahi hai.');
      err.status = 400;
      throw err;
    }
    const approxBytes = Math.floor((data.length * 3) / 4);
    if (approxBytes > 8 * 1024 * 1024) {
      const err = new Error('File 8 MB se bari hai. Chhoti file upload karein.');
      err.status = 413;
      throw err;
    }
  }
  if (!text && !data) {
    const err = new Error('File khaali hai ya parhi nahi ja saki.');
    err.status = 400;
    throw err;
  }
  return { name, mimeType, text, data };
}

function isBinaryMultimodal(att) {
  return Boolean(att && att.data && (att.mimeType === 'application/pdf' || att.mimeType.startsWith('image/')));
}

function buildTextOnlyMessages(messages, attachment) {
  if (!attachment || !attachment.text) return messages;
  const copy = messages.map((m) => ({ ...m }));
  const lastIdx = copy.length - 1;
  const docBlock = `\n\n--- Attached Document: ${attachment.name} (${attachment.mimeType}) ---\n${attachment.text}\n--- End Document ---`;
  if (lastIdx >= 0 && copy[lastIdx].role === 'user') {
    copy[lastIdx].content = `${copy[lastIdx].content}${docBlock}`;
  } else {
    copy.push({ role: 'user', content: `Please analyze this document.${docBlock}` });
  }
  return copy;
}

async function callGemini(messages, systemText, attachment, timeoutMs) {
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: String(m.content || '').slice(0, 12000) }],
  }));

  if (attachment && contents.length > 0) {
    let target = contents[contents.length - 1];
    if (target.role !== 'user') {
      target = { role: 'user', parts: [{ text: 'Please analyze this attachment.' }] };
      contents.push(target);
    }
    if (isBinaryMultimodal(attachment)) {
      target.parts.unshift({
        inlineData: {
          mimeType: attachment.mimeType,
          data: attachment.data,
        },
      });
      target.parts[target.parts.length - 1].text =
        `[Attached file: ${attachment.name}]\n` + target.parts[target.parts.length - 1].text;
    } else if (attachment.text) {
      target.parts[target.parts.length - 1].text +=
        `\n\n--- Attached Document: ${attachment.name} (${attachment.mimeType}) ---\n${attachment.text}\n--- End Document ---`;
    }
  }

  const j = await fetchJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': GEMINI_KEY,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048,
        },
      }),
    },
    timeoutMs
  );
  return j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
}

async function callCompatible(provider, messages, systemText, timeoutMs) {
  const j = await fetchJson(
    provider.url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.key}`,
        ...provider.headers,
      },
      body: JSON.stringify({
        model: provider.model,
        messages: [{ role: 'system', content: systemText }, ...messages],
        temperature: 0.7,
        max_tokens: 1800,
        ...provider.body,
      }),
    },
    timeoutMs
  );
  return j.choices?.[0]?.message?.content?.trim();
}

// Try each provider until one replies. Any failure (bad key, retired model, quota, outage)
// moves on to the next; upstream error text is logged, never sent to the client.
async function tryProviders(providers, totalMs = TOTAL_TIMEOUT_MS) {
  const deadline = Date.now() + totalMs;
  let allRateLimited = true;
  for (const [name, fn] of providers) {
    const left = deadline - Date.now();
    if (left <= 0) {
      allRateLimited = false;
      break;
    }
    try {
      const reply = await fn(Math.min(left, PROVIDER_TIMEOUT_MS));
      if (reply) return { reply, provider: name };
      allRateLimited = false;
    } catch (e) {
      if (e.status !== 429) allRateLimited = false;
      console.warn(`[provider] ${name} failed: ${e.status || e.name} ${String(e.message).slice(0, 200)}`);
    }
  }
  const err = new Error(
    allRateLimited
      ? 'Free AI limit filhaal poori ho gayi hai. Thori der baad koshish karein.'
      : 'Tamam configured AI providers filhaal unavailable hain.'
  );
  err.status = allRateLimited ? 429 : 502;
  throw err;
}

async function answer(messages, { language = 'auto', attachment = null, mode = '' } = {}) {
  const systemText = buildSystemInstruction(language, mode);
  const textMessages = buildTextOnlyMessages(messages, attachment);
  const binaryDoc = isBinaryMultimodal(attachment);
  const providers = [];

  if (GEMINI_KEY) {
    providers.push(['Gemini', (ms) => callGemini(messages, systemText, attachment, ms)]);
  }
  // Only route binary PDFs/images to text-only fallback providers when extracted text is also present
  if (!binaryDoc || attachment?.text) {
    for (const p of COMPATIBLE_PROVIDERS) {
      if (p.key) providers.push([p.name, (ms) => callCompatible(p, textMessages, systemText, ms)]);
    }
  }

  if (!providers.length) {
    if (binaryDoc) {
      const err = new Error('PDF aur image samajhne ke liye server par GEMINI_API_KEY configure honi chahiye.');
      err.status = 503;
      throw err;
    }
    const err = new Error('Server admin ne abhi koi API key configure nahi ki. README mein setup dekhein.');
    err.status = 503;
    throw err;
  }

  return tryProviders(providers);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const BLOCKED_STATIC_FILES = new Set(['.env', 'server.js', 'package.json', 'render.yaml', 'Dockerfile']);

function createServer({ answerFn = answer } = {}) {
  return http.createServer(async (req, res) => {
    let u;
    try {
      u = new URL(req.url, 'http://localhost');
    } catch {
      return send(req, res, 400, { error: 'Invalid URL' });
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(req));
      return res.end();
    }

    if (u.pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req) });
        return res.end();
      }
      return send(req, res, 200, {
        ok: true,
        service: 'Noonari AI',
        tagline: 'Har Insaan Ke Liye AI',
        version: '2.2.0',
        providers: configuredProviders(),
        anyProviderConfigured: Object.values(configuredProviders()).some(Boolean),
        authRequired: Boolean(APP_ACCESS_TOKEN),
        features: {
          languages: ['en', 'roman-ur', 'ur', 'skr'],
          pdf: Boolean(GEMINI_KEY),
          vision: Boolean(GEMINI_KEY),
          documents: true,
          creatorStudio: true,
        },
      });
    }

    if (req.method === 'POST' && (u.pathname === '/api/chat' || u.pathname === '/api/document')) {
      if (!checkAppToken(req)) {
        return send(req, res, 401, { error: 'Unauthorized: invalid access token.' });
      }
      const ip = getClientIp(req);
      if (!rateLimit(ip)) {
        return send(req, res, 429, { error: 'Aap bohat tezi se messages bhej rahe hain. Ek minute baad koshish karein.' });
      }
      try {
        const body = await readBody(req, u.pathname === '/api/document' ? MAX_DOC_BODY_BYTES : MAX_DOC_BODY_BYTES);
        if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > 20) {
          return send(req, res, 400, { error: 'Messages format durust nahi.' });
        }
        const messages = body.messages
          .map((m) => ({
            role: m.role === 'assistant' || m.role === 'bot' ? 'assistant' : 'user',
            content: String(m.content || '').slice(0, 12000).trim(),
          }))
          .filter((m) => m.content);

        const attachment = body.attachment ? normalizeAttachment(body.attachment) : null;
        if (!messages.length && !attachment) {
          return send(req, res, 400, { error: 'Pehle apna sawal likhein ya file attach karein.' });
        }
        if (!messages.length && attachment) {
          messages.push({ role: 'user', content: 'Please summarize this document in simple points.' });
        }
        const hasAttachment = Boolean(attachment);
        if (!hasAttachment && JSON.stringify(body).length > MAX_TEXT_BODY_BYTES) {
          return send(req, res, 413, { error: 'Message bohat lamba hai. Thoda chhota karein.' });
        }
        const language = typeof body.language === 'string' ? body.language : 'auto';
        const mode = body.mode === 'creator' ? 'creator' : '';
        const out = await answerFn(messages, { language, attachment, mode });
        return send(req, res, 200, out);
      } catch (e) {
        const status = e.status || 502;
        return send(req, res, status >= 400 && status < 600 ? status : 502, {
          error: e.message || 'AI service error',
        });
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(req, res, 405, { error: 'Method not allowed' });
    }

    let p;
    try {
      p = decodeURIComponent(u.pathname);
    } catch {
      return send(req, res, 400, { error: 'Bad path' });
    }
    if (p === '/') p = '/index.html';
    const baseName = path.basename(p);
    if (baseName.startsWith('.') || BLOCKED_STATIC_FILES.has(baseName)) {
      res.writeHead(404);
      return res.end('Not found');
    }

    const file = path.resolve(ROOT, '.' + p);
    if (!file.startsWith(ROOT + path.sep)) {
      return send(req, res, 403, { error: 'Forbidden' });
    }

    // Never expose internal android source, git, or test files over HTTP
    const rel = path.relative(ROOT, file).split(path.sep)[0];
    if (['android', 'tests', 'scripts', 'node_modules', '.git', '.github'].includes(rel)) {
      res.writeHead(404);
      return res.end('Not found');
    }

    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { 'X-Content-Type-Options': 'nosniff' });
        return res.end('Not found');
      }
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[path.extname(file)] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      });
      if (req.method === 'HEAD') return res.end();
      res.end(data);
    });
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`Noonari AI listening on http://${HOST}:${PORT}`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = { createServer, buildSystemInstruction, normalizeAttachment, answer, tryProviders, getClientIp };
