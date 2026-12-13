export const WEIGHTING_MODES = [
  {
    id: 'dBA',
    label: 'dBA',
    title: 'A-Weighting (dBA)',
    description:
      'Models human ear sensitivity at low-to-moderate levels. Rolls off deep bass and extreme highs. Best for speech, general ambient noise, and vocal/midrange balance.'
  },
  {
    id: 'dBB',
    label: 'dBB',
    title: 'B-Weighting (dBB)',
    description:
      'Intermediate curve for moderate-to-loud listening levels (~70–90 dB). Preserves more low-mid and bass energy than dBA while gently rolling off sub-bass.'
  },
  {
    id: 'dBC',
    label: 'dBC',
    title: 'C-Weighting (dBC)',
    description:
      'Nearly flat across 30 Hz–8 kHz with gentle roll-off at extremes. Standard for loud live sound, PA systems, concerts, and sub-bass checks.'
  },
  {
    id: 'dBZ',
    label: 'dBZ',
    title: 'Z-Weighting (dBZ)',
    description:
      'Zero weighting (flat 10 Hz–20 kHz response). Measures raw unweighted acoustic energy for system tuning, room modes, and true mic/PA response.'
  }
];

export const TIME_WEIGHTINGS = [
  { id: 'FAST', label: 'FAST', tauSeconds: 0.125, description: '125 ms time constant — catches quick vocal & transient peaks.' },
  { id: 'SLOW', label: 'SLOW', tauSeconds: 1.0, description: '1.0 s time constant — smooth readable average SPL.' }
];

export const OCTAVE_MODES = [
  {
    id: '1/1',
    label: '1/1',
    title: '1/1 Octave (10 Bands)',
    description: 'Broad octave-wide bars (31.5 Hz–16 kHz) for instant tonal balance overview.'
  },
  {
    id: '1/3',
    label: '1/3',
    title: '1/3 Octave (31 Bands)',
    description: 'Live-sound standard matching a 31-band graphic EQ (20 Hz–20 kHz).'
  },
  {
    id: '1/6',
    label: '1/6',
    title: '1/6 Octave (61 Bands)',
    description: 'High-resolution ~61-band view to pinpoint narrow room resonances.'
  },
  {
    id: 'FFT',
    label: 'FFT',
    title: 'FFT Curve (Fine Resolution)',
    description: 'Continuous fine-resolution spectrum curve for hunting exact feedback frequencies.'
  }
];

export const FFT_SIZE_OPTIONS = [
  { id: 2048, size: 2048, label: '2048', description: 'Fastest response (~23.4 Hz/bin at 48 kHz), coarser bass detail' },
  { id: 4096, size: 4096, label: '4096', description: 'Quick response (~11.7 Hz/bin), good general live metering' },
  { id: 8192, size: 8192, label: '8192', description: 'Balanced live-sound standard (~5.9 Hz/bin), clean 1/6-oct bass' },
  { id: 16384, size: 16384, label: '16384', description: 'Finest bass resolution (~2.9 Hz/bin), slightly slower updates' }
];

export const WINDOW_TYPES = [
  { id: 'Hann', label: 'Hann', description: 'Best all-around balance of frequency accuracy and low leakage' },
  { id: 'Hamming', label: 'Hamming', description: 'Slightly narrower main peak, good for close tonal signals' },
  { id: 'Blackman-H', label: 'Blackman-H', description: 'Ultra-low sidelobes; best for spotting weak feedback near loud bass' },
  { id: 'Flat-Top', label: 'Flat-Top', description: 'Most accurate peak dB amplitude, wider frequency lobes' },
  { id: 'Rect', label: 'Rect', description: 'No shaping; sharpest single-bin peak but highest spectral leakage' }
];

export const SPL_RANGE_PRESETS = [
  { id: 'Studio 20–100', label: 'Studio 20–100', minDb: 20, maxDb: 100 },
  { id: 'Standard 40–120', label: 'Standard 40–120', minDb: 40, maxDb: 120 },
  { id: 'Live/PA 50–140', label: 'Live/PA 50–140', minDb: 50, maxDb: 140 }
];

export const TARGET_PRESETS = [75, 80, 85, 90, 95, 100, 105];

export const REFERENCE_LEVELS = [
  { db: 194, label: 'Loudest Possible Tone', tone: 'extreme' },
  { db: 180, label: 'Rocket Launch', tone: 'extreme' },
  { db: 165, label: 'Shotgun', tone: 'extreme' },
  { db: 140, label: 'Jet Plane', tone: 'danger' },
  { db: 130, label: 'Amplified Rock & Roll', tone: 'danger' },
  { db: 120, label: 'Chainsaw', tone: 'danger' },
  { db: 117, label: 'Pneumatic Riveter', tone: 'danger' },
  { db: 115, label: 'Power Mower', tone: 'danger' },
  { db: 107, label: 'Diesel Truck', tone: 'danger' },
  { db: 100, label: 'Subway', tone: 'danger' },
  { db: 94, label: 'Food Blender', tone: 'danger' },
  { db: 90, label: 'Motorcycle', tone: 'caution' },
  { db: 88, label: 'Automobile', tone: 'caution' },
  { db: 80, label: 'Loud Singing', tone: 'caution' },
  { db: 75, label: 'Inside Car', tone: 'caution' },
  { db: 70, label: 'Conversation', tone: 'caution' },
  { db: 60, label: 'Quiet Street', tone: 'safe' },
  { db: 50, label: 'Quiet Home', tone: 'safe' },
  { db: 40, label: 'Quiet Whisper', tone: 'safe' },
  { db: 30, label: 'Rustling Leaves', tone: 'safe' },
  { db: 20, label: 'Soft Whisper', tone: 'safe' },
  { db: 0, label: 'Threshold of Hearing', tone: 'safe' }
];

export const DEFAULT_UNPROCESSED_OFFSET_DB = 100.0;

export function digitalZone(db, targetDb) {
  if (db >= targetDb) return 'red';
  if (db >= 75.0) return 'amber';
  if (db >= 65.0) return 'blue';
  return 'green';
}

export function zoneColorHex(zone) {
  switch (zone) {
    case 'red':
      return '#FF3D00';
    case 'amber':
      return '#FFB300';
    case 'blue':
      return '#3B82F6';
    default:
      return '#00E676';
  }
}

export function nearestReferenceLevel(db) {
  const target = Number.isFinite(db) ? db : 0;
  let best = REFERENCE_LEVELS[REFERENCE_LEVELS.length - 1];
  let bestDiff = Infinity;
  for (const item of REFERENCE_LEVELS) {
    const diff = Math.abs(item.db - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = item;
    }
  }
  return best;
}

export function classifyInputDevice(label = '', deviceId = '') {
  const s = `${label} ${deviceId}`.toLowerCase();
  if (s.includes('bluetooth') || s.includes('airpods') || s.includes('dji') || s.includes('hands-free') || s.includes('headset')) {
    return { type: 'bluetooth', displayLabel: 'Bluetooth' };
  }
  if (s.includes('usb') || s.includes('scarlett') || s.includes('focusrite') || s.includes('behringer') || s.includes('rode') || s.includes('shure') || s.includes('yeti')) {
    return { type: 'usb', displayLabel: 'USB Audio' };
  }
  if (s.includes('wired') || s.includes('line') || s.includes('headphone') || s.includes('jack')) {
    return { type: 'wired', displayLabel: 'Wired' };
  }
  return { type: 'builtin', displayLabel: 'Built-in' };
}

export function formatHz(hz) {
  if (hz >= 1000) {
    const k = hz / 1000;
    if (k >= 10 || Math.round(k * 10) % 10 === 0) {
      return `${Math.round(k)}k`;
    }
    return `${k.toFixed(1)}k`;
  }
  if (hz < 40) {
    return `${Math.round(hz)}`;
  }
  return `${Math.round(hz)}`;
}
