const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServer, buildSystemInstruction, normalizeAttachment, tryProviders } = require('../server.js');

async function withServer(answerFn, fn) {
  const server = createServer({ answerFn });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const base = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('buildSystemInstruction supports Urdu, Roman Urdu, Saraiki, English, and Creator mode', () => {
  assert.match(buildSystemInstruction('ur'), /Urdu/);
  assert.match(buildSystemInstruction('roman-ur'), /Roman Urdu/);
  assert.match(buildSystemInstruction('skr'), /Saraiki/);
  assert.match(buildSystemInstruction('en'), /English/);
  assert.match(buildSystemInstruction('auto'), /Har Insaan Ke Liye AI/);
  const creator = buildSystemInstruction('ur', 'creator');
  assert.match(creator, /Creator Studio Mode/);
  assert.match(creator, /Urdu/);
});

test('normalizeAttachment validates PDFs, text files, and rejects unsupported types', () => {
  const pdf = normalizeAttachment({
    name: 'notes.pdf',
    mimeType: 'application/pdf',
    data: Buffer.from('%PDF-1.4 fake').toString('base64'),
  });
  assert.equal(pdf.mimeType, 'application/pdf');
  assert.ok(pdf.data.length > 0);

  const txt = normalizeAttachment({
    name: 'notes.txt',
    mimeType: 'text/plain',
    text: 'Assalam-o-Alaikum',
  });
  assert.equal(txt.text, 'Assalam-o-Alaikum');

  assert.throws(() => normalizeAttachment({ name: 'bad.exe', mimeType: 'application/octet-stream', data: 'AAAA' }));
  assert.throws(() => normalizeAttachment({ name: 'bad.pdf', mimeType: 'application/pdf', data: '!!!invalid!!!' }));
});

test('GET /api/health returns service info without exposing secrets', async () => {
  await withServer(async () => ({ reply: 'ok', provider: 'Mock' }), async (base) => {
    const r = await fetch(`${base}/api/health`);
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.service, 'Noonari AI');
    assert.equal(j.tagline, 'Har Insaan Ke Liye AI');
    assert.ok(Array.isArray(j.features.languages));
    assert.deepEqual(j.features.languages, ['en', 'roman-ur', 'ur', 'skr']);
    assert.equal(j.features.creatorStudio, true);
    assert.equal(JSON.stringify(j).includes('AIza'), false);
  });
});

test('OPTIONS /api/chat returns CORS preflight headers', async () => {
  await withServer(async () => ({ reply: 'ok', provider: 'Mock' }), async (base) => {
    const r = await fetch(`${base}/api/chat`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://noonari.app' },
    });
    assert.equal(r.status, 204);
    assert.ok(r.headers.get('access-control-allow-methods').includes('POST'));
  });
});

test('POST /api/chat passes history, language, and mode and handles validation', async () => {
  let received = null;
  await withServer(async (messages, opts) => {
    received = { messages, opts };
    return { reply: 'Wa Alaikum Assalam! Main madad ke liye tayar hoon.', provider: 'Gemini' };
  }, async (base) => {
    const bad = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [] }),
    });
    assert.equal(bad.status, 400);

    const good = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: 'skr',
        mode: 'creator',
        messages: [
          { role: 'user', content: 'Salam' },
          { role: 'bot', content: 'Wa Alaikum Assalam' },
          { role: 'user', content: 'Kya haal hai?' },
        ],
      }),
    });
    assert.equal(good.status, 200);
    const j = await good.json();
    assert.equal(j.provider, 'Gemini');
    assert.equal(received.opts.language, 'skr');
    assert.equal(received.opts.mode, 'creator');
    assert.equal(received.messages.length, 3);
    assert.equal(received.messages[1].role, 'assistant');
  });
});

test('POST /api/document accepts PDF and text attachments', async () => {
  let received = null;
  await withServer(async (messages, opts) => {
    received = { messages, opts };
    return { reply: 'Document summary ready.', provider: 'Gemini' };
  }, async (base) => {
    const r = await fetch(`${base}/api/document`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: 'ur',
        messages: [{ role: 'user', content: 'خلاصہ لکھیں' }],
        attachment: {
          name: 'report.pdf',
          mimeType: 'application/pdf',
          data: Buffer.from('%PDF-1.4 sample').toString('base64'),
        },
      }),
    });
    assert.equal(r.status, 200);
    assert.equal(received.opts.attachment.name, 'report.pdf');
    assert.equal(received.opts.attachment.mimeType, 'application/pdf');
  });
});

test('Static server serves index.html and blocks sensitive files', async () => {
  await withServer(async () => ({ reply: 'ok', provider: 'Mock' }), async (base) => {
    const idx = await fetch(`${base}/`);
    assert.equal(idx.status, 200);
    const html = await idx.text();
    assert.ok(html.includes('Noonari AI'));
    assert.ok(html.includes('Har Insaan Ke Liye AI'));

    for (const blocked of ['/server.js', '/.env', '/package.json', '/android/build.gradle', '/tests/server.test.js']) {
      const res = await fetch(`${base}${blocked}`);
      assert.equal(res.status, 404, `Expected 404 for ${blocked}`);
    }
  });
});

test('index.html has no v1 regressions and supports all required features', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.equal(html.includes("m.role==='user'||m.role==='assistant'"), false);
  assert.equal(html.includes("\\\\n\\\\nServer admin"), false);
  for (const needle of ['roman-ur', 'اردو', 'سرائیکی', 'English', 'NoonariNative', 'pickDocument', 'startVoiceInput', 'speakText', 'data-theme', 'creatorModal', 'FREE_TOOLS', 'YouTube Create', 'Pexels', 'Pixabay']) {
    assert.ok(html.includes(needle), `Missing feature marker: ${needle}`);
  }
  const synced = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'assets', 'index.html'), 'utf8');
  assert.equal(synced, html, 'Android assets/index.html is out of sync — run npm run sync-assets');
});

test('tryProviders skips failing providers and never leaks upstream error text', async () => {
  const fail = (status) => async () => {
    throw Object.assign(new Error('secret upstream detail'), { status });
  };
  const out = await tryProviders([['A', fail(401)], ['B', fail(404)], ['C', async () => 'hi']]);
  assert.deepEqual(out, { reply: 'hi', provider: 'C' });
  await assert.rejects(tryProviders([['A', fail(429)]]), (e) => e.status === 429 && !e.message.includes('secret'));
  await assert.rejects(tryProviders([['A', fail(401)]]), (e) => e.status === 502 && !e.message.includes('secret'));
});

test('getClientIp ignores forged X-Forwarded-For on Railway', () => {
  const before = { env: process.env.RAILWAY_ENVIRONMENT_ID };
  process.env.RAILWAY_ENVIRONMENT_ID = 'test';
  const { execFileSync } = require('node:child_process');
  const ip = execFileSync(process.execPath, ['-e', `
    const { getClientIp } = require('./server.js');
    process.stdout.write(getClientIp({ headers: { 'x-forwarded-for': '6.6.6.6', 'x-real-ip': '1.2.3.4' }, socket: {} }));
  `], { cwd: path.join(__dirname, '..'), env: { ...process.env, TRUST_PROXY: 'true' } }).toString();
  if (before.env === undefined) delete process.env.RAILWAY_ENVIRONMENT_ID;
  else process.env.RAILWAY_ENVIRONMENT_ID = before.env;
  assert.equal(ip, '1.2.3.4');
});
