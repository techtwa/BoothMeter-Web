export const ACCESS_CODE_SHA256 = '7bc2dd64a1e6c04a195cbd9c36ad43d69c06a30885655768507187eab3ac9774';
const ACCESS_STORAGE_KEY = 'boothmeter.accessUnlocked.v1';

export function normalizeAccessCode(input) {
  return String(input || '').trim().toUpperCase();
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyAccessCode(input) {
  const normalized = normalizeAccessCode(input);
  if (!normalized) return false;
  const hash = await sha256Hex(normalized);
  return hash === ACCESS_CODE_SHA256;
}

export function isGateUnlocked(storage = null) {
  const backend = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!backend) return false;
  try {
    return backend.getItem(ACCESS_STORAGE_KEY) === ACCESS_CODE_SHA256;
  } catch {
    return false;
  }
}

export function markGateUnlocked(storage = null) {
  const backend = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!backend) return;
  try {
    backend.setItem(ACCESS_STORAGE_KEY, ACCESS_CODE_SHA256);
  } catch {
    // Ignore storage errors
  }
}

export function clearGateUnlocked(storage = null) {
  const backend = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!backend) return;
  try {
    backend.removeItem(ACCESS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
