const COOKIE_AUTH = 'bm_auth';
const COOKIE_EDGE = 'bm_edge';
const TOKEN_PAYLOAD = 'boothmeter-authorized-v1';

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeAuthToken(secretRaw) {
  const normalized = String(secretRaw || '').trim().toUpperCase();
  if (!normalized) return '';
  return hmacHex(normalized, TOKEN_PAYLOAD);
}

async function sha256Bytes(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return new Uint8Array(digest);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return null;
}

function renderLoginHtml({ error = '' } = {}) {
  const errHtml = error ? `<div class="err">${error}</div>` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>BoothMeter™ — Tester Access</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100dvh; display: flex; align-items: center; justify-content: center; padding: 20px;
      background: radial-gradient(circle at top, #172030 0%, #0E1116 70%);
      color: #F1F5F9; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .card {
      width: 100%; max-width: 390px; background: #171C24; border: 1px solid #2D3748;
      border-radius: 18px; padding: 24px; box-shadow: 0 24px 64px rgba(0,0,0,0.65);
    }
    .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
    .dots { display: flex; flex-direction: column; gap: 4px; padding: 6px; background: #0E1116; border-radius: 10px; border: 1px solid #2D3748; }
    .dot { width: 8px; height: 8px; border-radius: 50%; }
    h1 { margin: 0 0 6px; font-size: 1.15rem; }
    p { margin: 0 0 14px; font-size: 0.85rem; color: #94A3B8; line-height: 1.45; }
    input {
      width: 100%; padding: 12px; border-radius: 10px; border: 1px solid #2D3748;
      background: #0E1116; color: #F1F5F9; font-size: 1rem; text-align: center;
      letter-spacing: 1.5px; text-transform: uppercase; font-family: ui-monospace, Menlo, monospace;
    }
    button {
      width: 100%; margin-top: 12px; padding: 11px 14px; border: none; border-radius: 10px;
      background: #38BDF8; color: #04131D; font-weight: 700; font-size: 0.92rem; cursor: pointer;
    }
    .err { margin-top: 10px; color: #FF3D00; font-size: 0.82rem; font-weight: 600; }
  </style>
</head>
<body>
  <form class="card" method="POST" action="/__unlock" autocomplete="off">
    <div class="brand">
      <div class="dots" aria-hidden="true">
        <span class="dot" style="background:#FF3D00"></span>
        <span class="dot" style="background:#FFB300"></span>
        <span class="dot" style="background:#3B82F6"></span>
        <span class="dot" style="background:#00E676"></span>
      </div>
      <div>
        <div style="font-weight:800;font-size:1.05rem;">BoothMeter<sup style="color:#38BDF8;">™</sup></div>
        <div style="font-size:0.7rem;color:#94A3B8;text-transform:uppercase;letter-spacing:0.6px;">Protected Tester Preview</div>
      </div>
    </div>
    <h1>Enter Access Code</h1>
    <p>Enter the invite code supplied by Tim to unlock BoothMeter™ on this device.</p>
    <input name="code" type="text" placeholder="Enter code" autocapitalize="characters" autocomplete="off" required autofocus />
    ${errHtml}
    <button type="submit">Unlock BoothMeter</button>
  </form>
</body>
</html>`;
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);

  // If Cloudflare Zero Trust Access already authenticated this visitor, pass through cleanly.
  if (request.headers.get('cf-access-authenticated-user-email') || request.headers.get('cf-access-jwt-assertion')) {
    const res = await next();
    const out = new Response(res.body, res);
    out.headers.append('Set-Cookie', `${COOKIE_EDGE}=1; Path=/; Secure; SameSite=Lax; Max-Age=86400`);
    return out;
  }

  const secretRaw = (env.ACCESS_CODE || '').trim().toUpperCase();
  if (!secretRaw) {
    return new Response(
      'BoothMeter setup incomplete: enable Cloudflare Access or add the ACCESS_CODE secret in Cloudflare Pages Settings -> Variables and Secrets.',
      { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }
    );
  }

  if (url.pathname === '/__lock') {
    const headers = new Headers({ Location: '/' });
    headers.append('Set-Cookie', `${COOKIE_AUTH}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
    headers.append('Set-Cookie', `${COOKIE_EDGE}=; Path=/; Secure; SameSite=Lax; Max-Age=0`);
    return new Response(null, { status: 303, headers });
  }

  if (url.pathname === '/__unlock' && request.method === 'POST') {
    const form = await request.formData();
    const submitted = String(form.get('code') || '').trim().toUpperCase();
    const [a, b] = await Promise.all([sha256Bytes(submitted), sha256Bytes(secretRaw)]);
    if (timingSafeEqual(a, b)) {
      const token = await hmacHex(secretRaw, TOKEN_PAYLOAD);
      const headers = new Headers({ Location: '/', 'Cache-Control': 'no-store' });
      headers.append('Set-Cookie', `${COOKIE_AUTH}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
      headers.append('Set-Cookie', `${COOKIE_EDGE}=1; Path=/; Secure; SameSite=Lax; Max-Age=2592000`);
      return new Response(null, { status: 303, headers });
    }
    return new Response(renderLoginHtml({ error: 'Invalid access code. Please double-check and try again.' }), {
      status: 401,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  const expectedToken = await hmacHex(secretRaw, TOKEN_PAYLOAD);
  const cookieToken = getCookie(request, COOKIE_AUTH) || '';
  const [cBytes, eBytes] = await Promise.all([sha256Bytes(cookieToken), sha256Bytes(expectedToken)]);
  if (cookieToken && timingSafeEqual(cBytes, eBytes)) {
    return next();
  }

  return new Response(renderLoginHtml(), {
    status: 401,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
