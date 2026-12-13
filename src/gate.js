export const ACCESS_CODE_SHA256 = '7bc2dd64a1e6c04a195cbd9c36ad43d69c06a30885655768507187eab3ac9774';
const ACCESS_STORAGE_KEY = 'boothmeter.accessUnlocked.v1';
const ACCESS_EMAIL_KEY = 'boothmeter.testerEmail.v1';

export function normalizeAccessCode(input) {
  return String(input || '').trim().toUpperCase();
}

export function normalizeEmail(input) {
  return String(input || '').trim().toLowerCase();
}

export function isValidEmail(input) {
  const email = normalizeEmail(input);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

// Compact pure-JS SHA-256 fallback so hashing never fails in non-HTTPS or restricted WebViews
function pureSha256Hex(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words = [];
  const utf8 = unescape(encodeURIComponent(ascii));
  const asciiBitLength = utf8.length * 8;

  const hash = (pureSha256Hex._h = pureSha256Hex._h || []);
  const k = (pureSha256Hex._k = pureSha256Hex._k || []);
  let primeCounter = k.length;

  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let padded = utf8 + '\x80';
  while ((padded.length % 64) - 56) padded += '\x00';
  for (let i = 0; i < padded.length; i++) {
    const j = padded.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  const h = hash.slice(0, 8);
  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = h.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = h[0];
      const e = h[4];
      const temp1 =
        h[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & h[5]) ^ (~e & h[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
      h.unshift((temp1 + temp2) | 0);
      h[4] = (h[4] + temp1) | 0;
      h.pop();
    }
    for (let i = 0; i < 8; i++) h[i] = (h[i] + oldHash[i]) | 0;
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (h[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function sha256Hex(text) {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const bytes = new TextEncoder().encode(text);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return pureSha256Hex(text);
    }
  }
  return pureSha256Hex(text);
}

export async function verifyAccessCode(input) {
  const normalized = normalizeAccessCode(input);
  if (!normalized) return false;
  const hash = await sha256Hex(normalized);
  return hash === ACCESS_CODE_SHA256;
}

export function getUnlockedEmail(storage = null) {
  const backend = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!backend) return '';
  try {
    return normalizeEmail(backend.getItem(ACCESS_EMAIL_KEY) || '');
  } catch {
    return '';
  }
}

export function isGateUnlocked(storage = null) {
  const backend = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!backend) return false;
  try {
    return backend.getItem(ACCESS_STORAGE_KEY) === ACCESS_CODE_SHA256 && isValidEmail(getUnlockedEmail(backend));
  } catch {
    return false;
  }
}

export function markGateUnlocked(email, storage = null) {
  const backend = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!backend) return;
  try {
    backend.setItem(ACCESS_STORAGE_KEY, ACCESS_CODE_SHA256);
    backend.setItem(ACCESS_EMAIL_KEY, normalizeEmail(email));
  } catch {
    // Ignore storage errors
  }
}

export function clearGateUnlocked(storage = null) {
  const backend = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!backend) return;
  try {
    backend.removeItem(ACCESS_STORAGE_KEY);
    backend.removeItem(ACCESS_EMAIL_KEY);
  } catch {
    // Ignore storage errors
  }
}
