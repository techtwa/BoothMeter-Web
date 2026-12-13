import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_UNPROCESSED_OFFSET_DB,
  REFERENCE_LEVELS,
  digitalZone,
  nearestReferenceLevel
} from '../src/models.js';
import { DspEngine, Fft, WeightingFilter } from '../src/dsp.js';
import { CalibrationStore } from '../src/storage.js';
import { clearGateUnlocked, getUnlockedEmail, isGateUnlocked, isValidEmail, markGateUnlocked, verifyAccessCode } from '../src/gate.js';

function makeSine(freqHz, sampleRateHz, count, amplitude = 0.5) {
  const arr = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    arr[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRateHz);
  }
  return arr;
}

test('Weighting filters match IEC 61672-1 at 1 kHz and expected bass/high rolloffs', () => {
  const fs = 48000;
  const aFilter = new WeightingFilter('dBA', fs);
  const bFilter = new WeightingFilter('dBB', fs);
  const cFilter = new WeightingFilter('dBC', fs);
  const zFilter = new WeightingFilter('dBZ', fs);

  assert.ok(Math.abs(aFilter.gainDbAt(1000)) < 0.25);
  assert.ok(Math.abs(bFilter.gainDbAt(1000)) < 0.25);
  assert.ok(Math.abs(cFilter.gainDbAt(1000)) < 0.25);
  assert.equal(zFilter.gainDbAt(63), 0);

  // IEC 61672-1 at 100 Hz: dBA ~ -19.1 dB, dBB ~ -5.6 dB, dBC ~ -0.3 dB
  assert.ok(Math.abs(aFilter.gainDbAt(100) - -19.1) < 0.5);
  assert.ok(Math.abs(bFilter.gainDbAt(100) - -5.6) < 0.6);
  assert.ok(Math.abs(cFilter.gainDbAt(100) - -0.3) < 0.5);
});

test('All FFT window types preserve 1 kHz sine energy within tolerance', () => {
  const fs = 48000;
  const n = 4096;
  const amp = 0.4;
  const sine = makeSine(1000, fs, n, amp);
  const expectedPower = (amp * amp) / 2;

  for (const win of ['Hann', 'Hamming', 'Blackman-H', 'Flat-Top', 'Rect']) {
    const bins = Fft.realMagnitudeSquared(sine, n, win);
    let total = 0;
    for (let i = 1; i < bins.length; i++) total += bins[i];
    const ratioDb = 10 * Math.log10(total / expectedPower);
    assert.ok(Math.abs(ratioDb) < 0.3, `${win} power mismatch: ${ratioDb} dB`);
  }
});

test('DspEngine preserves 20 Hz, rejects DC, and masks above-Nyquist bands at 16 kHz', () => {
  const engine20 = new DspEngine(48000, 8192);
  const sine20 = makeSine(20, 48000, 48000, 0.5);
  const snap20 = engine20.processSamples(sine20, {
    weighting: 'dBZ',
    tauSeconds: 0.125,
    octaveMode: '1/3',
    offsetDb: 0,
    fftSize: 8192,
    windowType: 'Hann'
  });
  assert.ok(Math.abs(snap20.rawDbfs - -9.03) < 0.8);

  const engine = new DspEngine(16000, 4096);
  const block = new Float64Array(2048).fill(0.5);
  let snap = null;
  for (let k = 0; k < 12; k++) {
    snap = engine.processSamples(block, {
      weighting: 'dBZ',
      tauSeconds: 0.125,
      octaveMode: '1/3',
      offsetDb: 100,
      fftSize: 4096,
      windowType: 'Hann'
    });
  }

  assert.ok(snap.currentDb < 50, `DC should decay cleanly, got ${snap.currentDb}`);
  assert.ok(snap.bands && snap.bands.length === 31);
  const band20k = snap.bands.find((b) => b.centerHz === 20000);
  const band4k = snap.bands.find((b) => b.centerHz === 4000);
  assert.equal(band20k.isActive, false);
  assert.equal(band4k.isActive, true);
});

test('StoplightZone maps Green <65, Blue 65..<75, Amber 75..<target, Red >=target', () => {
  assert.equal(digitalZone(58, 85), 'green');
  assert.equal(digitalZone(65, 85), 'blue');
  assert.equal(digitalZone(74.9, 85), 'blue');
  assert.equal(digitalZone(75, 85), 'amber');
  assert.equal(digitalZone(84.9, 85), 'amber');
  assert.equal(digitalZone(85, 85), 'red');
});

test('ReferenceLevels has 22 rows and nearest matching works accurately', () => {
  assert.equal(REFERENCE_LEVELS.length, 22);
  assert.equal(nearestReferenceLevel(71).label, 'Conversation');
  assert.equal(nearestReferenceLevel(129).label, 'Amplified Rock & Roll');
});

test('CalibrationStore persists per-device offsets and last selected mic cleanly', () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v))
  };
  const store = new CalibrationStore(mockStorage);
  const usbMic = { key: 'usb-1', name: 'DJI Mic Receiver', type: 'bluetooth' };

  const initial = store.getProfile(usbMic);
  assert.equal(initial.isCalibrated, false);
  assert.equal(initial.offsetDb, DEFAULT_UNPROCESSED_OFFSET_DB);

  store.saveCalibration({ device: usbMic, offsetDb: 106.5, referenceDb: 94.0, isCalibrated: true });
  store.saveLastSelectedDeviceKey('usb-1');

  const store2 = new CalibrationStore(mockStorage);
  assert.equal(store2.getLastSelectedDeviceKey(), 'usb-1');
  const loaded = store2.getProfile(usbMic);
  assert.equal(loaded.isCalibrated, true);
  assert.equal(loaded.offsetDb, 106.5);
  assert.equal(loaded.referenceDb, 94.0);
});

test('Access gate validates SHA-256 digest and lock/unlock persistence', async () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  assert.equal(isValidEmail('buddy@example.com'), true);
  assert.equal(isValidEmail('bad-email'), false);
  assert.equal(await verifyAccessCode('BOOTH2026'), true);
  assert.equal(await verifyAccessCode(' booth2026 '), true);
  assert.equal(await verifyAccessCode('invalid'), false);
  assert.equal(isGateUnlocked(mockStorage), false);
  markGateUnlocked('Buddy@Example.com', mockStorage);
  assert.equal(isGateUnlocked(mockStorage), true);
  assert.equal(getUnlockedEmail(mockStorage), 'buddy@example.com');
  clearGateUnlocked(mockStorage);
  assert.equal(isGateUnlocked(mockStorage), false);
});
