import {
  DEFAULT_UNPROCESSED_OFFSET_DB,
  FFT_SIZE_OPTIONS,
  OCTAVE_MODES,
  REFERENCE_LEVELS,
  SPL_RANGE_PRESETS,
  TARGET_PRESETS,
  TIME_WEIGHTINGS,
  WEIGHTING_MODES,
  WINDOW_TYPES,
  digitalZone,
  nearestReferenceLevel,
  zoneColorHex
} from './models.js?v=7';
import { DspEngine } from './dsp.js?v=7';
import { CalibrationStore } from './storage.js?v=7';
import { WebAudioCaptureManager } from './audio.js?v=7';
import {
  clearGateUnlocked,
  getUnlockedEmail,
  isGateUnlocked,
  isValidEmail,
  markGateUnlocked,
  verifyAccessCode
} from './gate.js?v=7';

const store = new CalibrationStore();
const prefs = store.loadPrefs();

const state = {
  activeTab: 'meter',
  weighting: prefs.weighting || 'dBA',
  timeWeighting: prefs.timeWeighting || 'SLOW',
  octaveMode: prefs.octaveMode || '1/3',
  fftSize: prefs.fftSize || 8192,
  windowType: prefs.windowType || 'Hann',
  splRange: SPL_RANGE_PRESETS.find((p) => p.id === prefs.splRangeId) || SPL_RANGE_PRESETS[1],
  targetDb: Number.isFinite(prefs.targetDb) ? prefs.targetDb : 85,
  peakHoldEnabled: prefs.peakHoldEnabled !== false,
  devices: [],
  activeDevice: null,
  activeProfile: null,
  allProfiles: store.loadAllProfiles(),
  pendingManualOffsetDb: DEFAULT_UNPROCESSED_OFFSET_DB,
  recentRawDbfs: [],
  inspectedIndex: null,
  isLive: false,
  snapshot: {
    currentDb: 0,
    rawDbfs: -120,
    minDb: 0,
    maxDb: 0,
    avgDb: 0,
    bands: [],
    peakFrequencyHz: 0,
    peakFrequencyDb: 0,
    sampleRateHz: 48000
  }
};

const dspEngine = new DspEngine(48000, state.fftSize);

const audioManager = new WebAudioCaptureManager({
  initialSelectedKey: store.getLastSelectedDeviceKey(),
  onSamples: (samples, sampleRate) => {
    dspEngine.updateSampleRate(sampleRate);
    const timeCfg = TIME_WEIGHTINGS.find((t) => t.id === state.timeWeighting) || TIME_WEIGHTINGS[1];
    const snap = dspEngine.processSamples(samples, {
      weighting: state.weighting,
      tauSeconds: timeCfg.tauSeconds,
      octaveMode: state.octaveMode,
      offsetDb: state.pendingManualOffsetDb,
      fftSize: state.fftSize,
      windowType: state.windowType
    });
    if (!snap) return;

    state.recentRawDbfs.push(snap.rawDbfs);
    if (state.recentRawDbfs.length > 6) state.recentRawDbfs.shift();

    state.snapshot = {
      currentDb: snap.currentDb,
      rawDbfs: snap.rawDbfs,
      minDb: Number.isFinite(snap.minDb) ? snap.minDb : 0,
      maxDb: Number.isFinite(snap.maxDb) ? snap.maxDb : 0,
      avgDb: Number.isFinite(snap.avgDb) ? snap.avgDb : 0,
      bands: snap.bands || state.snapshot.bands,
      peakFrequencyHz: snap.peakFrequencyHz ?? state.snapshot.peakFrequencyHz,
      peakFrequencyDb: snap.peakFrequencyDb ?? state.snapshot.peakFrequencyDb,
      sampleRateHz: snap.sampleRateHz
    };
  },
  onDevicesUpdated: (devices, active) => {
    state.devices = devices;
    state.activeDevice = active;
    if (active) {
      const profile = state.allProfiles[active.key] || store.getProfile(active);
      state.activeProfile = profile;
      state.pendingManualOffsetDb = profile.offsetDb;
      store.saveLastSelectedDeviceKey(active.key);
    }
    renderStaticControls();
    renderDeviceList();
  },
  onStatusChange: ({ running }) => {
    state.isLive = running;
    updateMicStatusButtons();
  }
});

// DOM references
const el = {
  micPowerBtn: document.getElementById('mic-power-btn'),
  micBanner: document.getElementById('mic-banner'),
  bannerStartBtn: document.getElementById('banner-start-btn'),
  tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
  panels: {
    chart: document.getElementById('view-chart'),
    meter: document.getElementById('view-meter'),
    spectrum: document.getElementById('view-spectrum'),
    calibrate: document.getElementById('view-calibrate')
  },
  // Chart
  chartLiveInline: document.getElementById('chart-live-inline'),
  chartLiveSpl: document.getElementById('chart-live-spl'),
  chartLiveDesc: document.getElementById('chart-live-desc'),
  refRowsWrap: document.getElementById('ref-rows-wrap'),
  // Meter
  meterMicBtn: document.getElementById('meter-mic-btn'),
  meterMicName: document.getElementById('meter-mic-name'),
  meterMicStatus: document.getElementById('meter-mic-status'),
  lampRed: document.getElementById('lamp-red'),
  lampAmber: document.getElementById('lamp-amber'),
  lampBlue: document.getElementById('lamp-blue'),
  lampGreen: document.getElementById('lamp-green'),
  meterDbValue: document.getElementById('meter-db-value'),
  meterDbSub: document.getElementById('meter-db-sub'),
  barTagSpeaking: document.getElementById('bar-tag-speaking'),
  barTagTarget: document.getElementById('bar-tag-target'),
  meterBarCanvas: document.getElementById('meter-bar-canvas'),
  meterScaleTicks: document.getElementById('meter-scale-ticks'),
  legendTargetAmber: document.getElementById('legend-target-amber'),
  legendTargetRed: document.getElementById('legend-target-red'),
  meterBtnWeighting: document.getElementById('meter-btn-weighting'),
  meterBtnSpeed: document.getElementById('meter-btn-speed'),
  meterBtnScale: document.getElementById('meter-btn-scale'),
  meterBtnTarget: document.getElementById('meter-btn-target'),
  targetDbDisplay: document.getElementById('target-db-display'),
  targetSubHint: document.getElementById('target-sub-hint'),
  statMin: document.getElementById('stat-min'),
  statAvg: document.getElementById('stat-avg'),
  statMax: document.getElementById('stat-max'),
  meterResetBtn: document.getElementById('meter-reset-btn'),
  meterOpenRtaBtn: document.getElementById('meter-open-rta-btn'),
  // RTA
  rtaSubtitle: document.getElementById('rta-subtitle'),
  rtaPeakReadout: document.getElementById('rta-peak-readout'),
  rtaSamplerateBadge: document.getElementById('rta-samplerate-badge'),
  rtaBtnBands: document.getElementById('rta-btn-bands'),
  rtaBtnWeight: document.getElementById('rta-btn-weight'),
  rtaBtnScale: document.getElementById('rta-btn-scale'),
  rtaBtnFft: document.getElementById('rta-btn-fft'),
  rtaBtnWindow: document.getElementById('rta-btn-window'),
  rtaCursorBar: document.getElementById('rta-cursor-bar'),
  rtaCanvas: document.getElementById('rta-canvas'),
  rtaDspDesc: document.getElementById('rta-dsp-desc'),
  rtaPeakToggleBtn: document.getElementById('rta-peak-toggle-btn'),
  rtaPeakResetBtn: document.getElementById('rta-peak-reset-btn'),
  // Calibrate
  calRefreshDevicesBtn: document.getElementById('cal-refresh-devices-btn'),
  calDeviceList: document.getElementById('cal-device-list'),
  calRawDbfs: document.getElementById('cal-raw-dbfs'),
  calSplVal: document.getElementById('cal-spl-val'),
  calBtnWeighting: document.getElementById('cal-btn-weighting'),
  calTargetInput: document.getElementById('cal-target-input'),
  calAutoSaveBtn: document.getElementById('cal-auto-save-btn'),
  calFeedbackMsg: document.getElementById('cal-feedback-msg'),
  calOffsetReadout: document.getElementById('cal-offset-readout'),
  calOffsetSlider: document.getElementById('cal-offset-slider'),
  calNudgeDown: document.getElementById('cal-nudge-down'),
  calNudgeUp: document.getElementById('cal-nudge-up'),
  calManualSaveBtn: document.getElementById('cal-manual-save-btn'),
  calResetBtn: document.getElementById('cal-reset-btn'),
  // Modal
  modalBackdrop: document.getElementById('option-modal-backdrop'),
  modalTitle: document.getElementById('modal-title'),
  modalExtra: document.getElementById('modal-extra'),
  modalOptionsList: document.getElementById('modal-options-list'),
  modalCloseBtn: document.getElementById('modal-close-btn')
};

function persistPrefs() {
  store.savePrefs({
    weighting: state.weighting,
    timeWeighting: state.timeWeighting,
    octaveMode: state.octaveMode,
    fftSize: state.fftSize,
    windowType: state.windowType,
    splRangeId: state.splRange.id,
    targetDb: state.targetDb,
    peakHoldEnabled: state.peakHoldEnabled
  });
}

function switchTab(tab) {
  state.activeTab = tab;
  el.tabButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
  Object.entries(el.panels).forEach(([k, panel]) => {
    panel.hidden = k !== tab;
  });
  if (tab === 'chart') renderReferenceChart();
}

async function toggleMicPower() {
  if (state.isLive) {
    await audioManager.stop();
  } else {
    try {
      await audioManager.start(state.activeDevice?.key || store.getLastSelectedDeviceKey());
      el.micBanner.hidden = true;
    } catch (err) {
      el.micBanner.hidden = false;
      el.micBanner.querySelector('.mic-banner-text').textContent = `Mic Error: ${err.message}`;
    }
  }
}

function updateMicStatusButtons() {
  el.micPowerBtn.textContent = state.isLive ? '● Mic Live' : 'Start Mic';
  el.micPowerBtn.classList.toggle('live', state.isLive);
  if (state.isLive) {
    el.micBanner.hidden = true;
  }
}

function setWeighting(id) {
  state.recentRawDbfs = [];
  state.weighting = id;
  state.snapshot.minDb = 0;
  state.snapshot.maxDb = 0;
  state.snapshot.avgDb = 0;
  dspEngine.resetStats();
  persistPrefs();
  renderStaticControls();
}

function setTimeWeighting(id) {
  state.recentRawDbfs = [];
  state.timeWeighting = id;
  state.snapshot.minDb = 0;
  state.snapshot.maxDb = 0;
  state.snapshot.avgDb = 0;
  dspEngine.resetStats();
  persistPrefs();
  renderStaticControls();
}

function setOctaveMode(id) {
  state.octaveMode = id;
  state.inspectedIndex = null;
  dspEngine.resetPeakHold();
  persistPrefs();
  renderStaticControls();
}

function setFftSize(size) {
  state.fftSize = size;
  state.inspectedIndex = null;
  dspEngine.resetPeakHold();
  persistPrefs();
  renderStaticControls();
}

function setWindowType(id) {
  state.windowType = id;
  dspEngine.resetPeakHold();
  persistPrefs();
  renderStaticControls();
}

function setSplRange(id) {
  const found = SPL_RANGE_PRESETS.find((p) => p.id === id);
  if (found) {
    state.splRange = found;
    persistPrefs();
    renderStaticControls();
  }
}

function setTargetDb(val) {
  if (!Number.isFinite(val)) return;
  state.targetDb = Math.min(Math.max(Math.round(val), 40), 140);
  persistPrefs();
  renderStaticControls();
}

function buildRefRow(item, nearestDb, activeHex) {
  const matched = item.db === nearestDb;
  const row = document.createElement('div');
  row.className = `ref-row ${item.tone}${matched ? ' matched' : ''}`;
  if (matched) {
    row.style.borderColor = activeHex;
    row.style.background = `${activeHex}2E`;
  }
  const dbSpan = document.createElement('span');
  dbSpan.className = 'ref-db mono';
  dbSpan.textContent = `${item.db} ~`;
  dbSpan.style.color = matched ? activeHex : '';

  const lblSpan = document.createElement('span');
  lblSpan.className = 'ref-lbl';
  lblSpan.textContent = item.label;

  row.append(dbSpan, lblSpan);
  if (matched) {
    const pill = document.createElement('span');
    pill.className = 'ref-pill';
    pill.style.background = activeHex;
    pill.textContent = 'NOW';
    row.append(pill);
  }
  return row;
}

function renderReferenceChart() {
  const currentDb = state.snapshot.currentDb;
  const nearest = nearestReferenceLevel(currentDb);
  const activeHex = zoneColorHex(digitalZone(currentDb, state.targetDb));
  const clamped = Math.min(Math.max(currentDb, 0), 150);

  el.chartLiveInline.textContent = `${clamped.toFixed(1)} ${state.weighting} • ${nearest.label}`;
  el.chartLiveInline.style.color = activeHex;
  el.chartLiveSpl.textContent = `${clamped.toFixed(1)} ${state.weighting}`;
  el.chartLiveSpl.style.color = activeHex;
  el.chartLiveDesc.textContent = `${nearest.label} (~${nearest.db} dB)`;

  const isWide = window.innerWidth >= 720;
  el.refRowsWrap.innerHTML = '';
  if (isWide) {
    const half = Math.ceil(REFERENCE_LEVELS.length / 2);
    const leftCol = document.createElement('div');
    leftCol.className = 'ref-col';
    REFERENCE_LEVELS.slice(0, half).forEach((item) => leftCol.appendChild(buildRefRow(item, nearest.db, activeHex)));

    const rightCol = document.createElement('div');
    rightCol.className = 'ref-col';
    REFERENCE_LEVELS.slice(half).forEach((item) => rightCol.appendChild(buildRefRow(item, nearest.db, activeHex)));

    el.refRowsWrap.append(leftCol, rightCol);
  } else {
    REFERENCE_LEVELS.forEach((item) => el.refRowsWrap.appendChild(buildRefRow(item, nearest.db, activeHex)));
  }
}

function renderStaticControls() {
  const shortScale = `${state.splRange.minDb}–${state.splRange.maxDb}`;
  const weightMeta = WEIGHTING_MODES.find((w) => w.id === state.weighting);
  const fftMeta = FFT_SIZE_OPTIONS.find((f) => f.size === state.fftSize);
  const winMeta = WINDOW_TYPES.find((w) => w.id === state.windowType);

  // Mic bar
  const devName = state.activeDevice ? state.activeDevice.name : 'Default Microphone';
  const isCal = Boolean(state.activeProfile?.isCalibrated);
  el.meterMicName.textContent = devName;
  el.meterMicStatus.textContent = isCal
    ? `Calibrated (${state.activeProfile.offsetDb >= 0 ? '+' : ''}${state.activeProfile.offsetDb.toFixed(1)} dB)`
    : 'Uncalibrated (est.)';
  el.meterMicStatus.className = `mic-cal-badge ${isCal ? 'green' : 'amber'}`;

  // Meter pills & target
  el.meterBtnWeighting.querySelector('.pill-val').textContent = state.weighting;
  el.meterBtnSpeed.querySelector('.pill-val').textContent = state.timeWeighting;
  el.meterBtnScale.querySelector('.pill-val').textContent = shortScale;
  el.targetDbDisplay.textContent = `${state.targetDb} dB`;
  el.targetSubHint.textContent = `Red ≥ ${state.targetDb}`;
  el.legendTargetAmber.textContent = `${state.targetDb}`;
  el.legendTargetRed.textContent = `${state.targetDb}`;

  // Bar ticks & floating labels
  const min = state.splRange.minDb;
  const max = state.splRange.maxDb;
  const span = Math.max(max - min, 10);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(min + span * f));
  el.meterScaleTicks.innerHTML = ticks.map((t) => `<span>${t}</span>`).join('');

  const speakPct = Math.min(Math.max(((70 - min) / span) * 100, 8), 92);
  const targetPct = Math.min(Math.max((((state.targetDb - 2.5) - min) / span) * 100, 8), 92);
  el.barTagSpeaking.style.left = `${speakPct}%`;
  el.barTagTarget.style.left = `${targetPct}%`;

  // RTA pills & description
  el.rtaBtnBands.querySelector('.pill-val').textContent = state.octaveMode;
  el.rtaBtnWeight.querySelector('.pill-val').textContent = state.weighting;
  el.rtaBtnScale.querySelector('.pill-val').textContent = shortScale;
  el.rtaBtnFft.querySelector('.pill-val').textContent = `${state.fftSize}`;
  el.rtaBtnWindow.querySelector('.pill-val').textContent = state.windowType;
  el.rtaDspDesc.innerHTML = `<strong>FFT ${state.fftSize}:</strong> ${fftMeta?.description || ''}<br/><strong>${state.windowType}:</strong> ${winMeta?.description || ''}`;
  el.rtaPeakToggleBtn.textContent = state.peakHoldEnabled ? 'Peak Hold: ON' : 'Peak Hold: OFF';
  el.rtaPeakToggleBtn.classList.toggle('cyan-active', state.peakHoldEnabled);

  // Calibrate controls
  el.calBtnWeighting.querySelector('.pill-val').textContent = weightMeta?.title || state.weighting;
  el.calOffsetSlider.value = `${Math.min(Math.max(state.pendingManualOffsetDb, 60), 140)}`;
  el.calOffsetReadout.textContent = `${state.pendingManualOffsetDb >= 0 ? '+' : ''}${state.pendingManualOffsetDb.toFixed(1)} dB`;
  el.calResetBtn.disabled = !isCal;
}

function renderDeviceList() {
  el.calDeviceList.innerHTML = '';
  if (state.devices.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'helper-note';
    empty.textContent = 'Start Live Mic to detect available microphones.';
    el.calDeviceList.appendChild(empty);
    return;
  }

  for (const dev of state.devices) {
    const selected = state.activeDevice?.key === dev.key;
    const prof = state.allProfiles[dev.key];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `device-item${selected ? ' selected' : ''}`;

    const left = document.createElement('div');
    left.innerHTML = `<div style="font-weight:700;font-size:0.86rem;">${escapeHtml(dev.name)}</div><div class="eyebrow">${escapeHtml(dev.displayLabel)}</div>`;

    const right = document.createElement('div');
    right.className = `mono ${prof?.isCalibrated ? 'green' : 'amber'}`;
    right.style.fontSize = '0.78rem';
    right.style.fontWeight = '700';
    right.textContent = prof?.isCalibrated
      ? `${prof.offsetDb >= 0 ? '+' : ''}${prof.offsetDb.toFixed(1)} dB`
      : 'Uncalibrated';

    btn.append(left, right);
    btn.addEventListener('click', () => {
      audioManager.selectDevice(dev.key);
    });
    el.calDeviceList.appendChild(btn);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function drawMeterBarCanvas(levelDb) {
  const canvas = el.meterBarCanvas;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = rect.width;
  const h = rect.height;
  ctx.clearRect(0, 0, w, h);

  const min = state.splRange.minDb;
  const max = state.splRange.maxDb;
  const span = Math.max(max - min, 10);

  // Speaking 65-75 background box
  const s0 = Math.min(Math.max((65 - min) / span, 0), 1);
  const s1 = Math.min(Math.max((75 - min) / span, 0), 1);
  if (s1 > s0) {
    ctx.fillStyle = 'rgba(186, 230, 253, 0.12)';
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
    ctx.lineWidth = 1;
    roundRect(ctx, w * s0, 0, w * (s1 - s0), h, 4, true, true);
  }

  // Dynamic Target [targetDb - 5 .. targetDb] background box
  const t0 = Math.min(Math.max(((state.targetDb - 5) - min) / span, 0), 1);
  const t1 = Math.min(Math.max((state.targetDb - min) / span, 0), 1);
  if (t1 > t0) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 1;
    roundRect(ctx, w * t0, 0, w * (t1 - t0), h, 4, true, true);
  }

  // 30 discrete LED segments
  const segments = 30;
  const gap = 3;
  const segW = (w - gap * (segments - 1)) / segments;
  const activeFrac = Math.min(Math.max((levelDb - min) / span, 0), 1);
  const activeCount = Math.round(activeFrac * segments);

  for (let i = 0; i < segments; i++) {
    const segDb = min + (span * (i + 1)) / segments;
    const lit = i < activeCount;
    ctx.fillStyle = lit ? zoneColorHex(digitalZone(segDb, state.targetDb)) : 'rgba(34, 41, 54, 0.88)';
    roundRect(ctx, i * (segW + gap), 4, segW, h - 8, 2, true, false);
  }

  // Target marker line
  const markerX = w * t1;
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(markerX, 1);
  ctx.lineTo(markerX, h - 1);
  ctx.stroke();
}

function drawRtaCanvas() {
  const canvas = el.rtaCanvas;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = rect.width;
  const h = rect.height;
  ctx.clearRect(0, 0, w, h);

  const minDb = state.splRange.minDb;
  const maxDb = state.splRange.maxDb;
  const span = Math.max(maxDb - minDb, 10);

  // Gridlines
  ctx.strokeStyle = 'rgba(45, 55, 72, 0.7)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#94A3B8';
  ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
  for (let i = 0; i <= 4; i++) {
    const y = (h * i) / 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    const dbVal = Math.round(maxDb - (span * i) / 4);
    ctx.fillText(`${dbVal}`, 4, i === 0 ? 10 : y - 3);
  }

  // Target line
  const targetY = Math.min(Math.max(h * (1 - (state.targetDb - minDb) / span), 0), h);
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = 'rgba(255, 179, 0, 0.75)';
  ctx.beginPath();
  ctx.moveTo(0, targetY);
  ctx.lineTo(w, targetY);
  ctx.stroke();
  ctx.restore();

  const bands = state.snapshot.bands;
  if (!bands || bands.length === 0) return;

  if (state.octaveMode === 'FFT') {
    const stepX = w / Math.max(bands.length - 1, 1);
    const livePts = [];
    const peakPts = [];
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      if (!b.isActive) continue;
      const x = i * stepX;
      const y = Math.min(Math.max(h * (1 - (b.levelDb - minDb) / span), 0), h);
      const py = Math.min(Math.max(h * (1 - (b.peakHoldDb - minDb) / span), 0), h);
      livePts.push([x, y]);
      peakPts.push([x, py]);
    }
    if (livePts.length > 1) {
      ctx.beginPath();
      ctx.moveTo(livePts[0][0], h);
      livePts.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.lineTo(livePts[livePts.length - 1][0], h);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
      grad.addColorStop(1, 'rgba(0, 230, 118, 0.08)');
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      livePts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (state.peakHoldEnabled && peakPts.length > 1) {
      ctx.beginPath();
      peakPts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.82)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
  } else {
    const slotW = w / bands.length;
    const barW = Math.max(slotW * 0.72, 2);
    const padX = (slotW - barW) / 2;
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      const x = i * slotW + padX;
      if (!b.isActive) {
        ctx.fillStyle = 'rgba(45, 55, 72, 0.35)';
        ctx.fillRect(x, h - 4, barW, 4);
        continue;
      }
      const norm = Math.min(Math.max((b.levelDb - minDb) / span, 0), 1);
      const barH = Math.max(norm * h, 2);
      const y = h - barH;
      ctx.fillStyle = zoneColorHex(digitalZone(b.levelDb, state.targetDb));
      roundRect(ctx, x, y, barW, barH, 2, true, false);

      if (state.peakHoldEnabled) {
        const py = Math.min(Math.max(h * (1 - (b.peakHoldDb - minDb) / span), 1), h - 2);
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(x, py - 1, barW, 2);
      }
    }
  }

  // Cursor line & readout
  if (state.inspectedIndex != null && bands[state.inspectedIndex]) {
    const idx = state.inspectedIndex;
    const b = bands[idx];
    const x =
      state.octaveMode === 'FFT'
        ? (idx / Math.max(bands.length - 1, 1)) * w
        : ((idx + 0.5) / bands.length) * w;
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();

    el.rtaCursorBar.hidden = false;
    el.rtaCursorBar.textContent = `Cursor: ${b.label} Hz  |  Live: ${b.levelDb.toFixed(1)} dB  |  Peak: ${b.peakHoldDb.toFixed(1)} dB`;
  } else {
    el.rtaCursorBar.hidden = true;
  }
}

function roundRect(ctx, x, y, width, height, radius, fill, stroke) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

function renderLiveLoop() {
  const snap = state.snapshot;
  const clamped = Math.min(Math.max(snap.currentDb, 0), 150);
  const zone = digitalZone(snap.currentDb, state.targetDb);
  const color = zoneColorHex(zone);

  if (state.activeTab === 'meter') {
    el.meterDbValue.textContent = clamped.toFixed(1);
    el.meterDbValue.style.color = color;
    el.meterDbSub.textContent = `${state.weighting} SPL • ${state.timeWeighting}`;
    el.lampRed.classList.toggle('on', zone === 'red');
    el.lampAmber.classList.toggle('on', zone === 'amber');
    el.lampBlue.classList.toggle('on', zone === 'blue');
    el.lampGreen.classList.toggle('on', zone === 'green');
    el.statMin.textContent = Math.min(Math.max(snap.minDb, 0), 150).toFixed(1);
    el.statAvg.textContent = Math.min(Math.max(snap.avgDb, 0), 150).toFixed(1);
    el.statMax.textContent = Math.min(Math.max(snap.maxDb, 0), 150).toFixed(1);
    drawMeterBarCanvas(snap.currentDb);
  } else if (state.activeTab === 'spectrum') {
    const peakHzStr =
      snap.peakFrequencyHz >= 1000
        ? `${(snap.peakFrequencyHz / 1000).toFixed(2)} kHz`
        : `${Math.round(snap.peakFrequencyHz)} Hz`;
    el.rtaSubtitle.textContent = `LIVE SPECTRUM (${state.octaveMode} • ${state.weighting})`;
    el.rtaPeakReadout.textContent = `Peak: ${peakHzStr} @ ${Math.min(Math.max(snap.peakFrequencyDb, 0), 150).toFixed(1)} dB`;
    el.rtaSamplerateBadge.textContent = `${Math.round(snap.sampleRateHz / 1000)} kHz`;
    drawRtaCanvas();
  } else if (state.activeTab === 'chart') {
    renderReferenceChart();
  } else if (state.activeTab === 'calibrate') {
    el.calRawDbfs.textContent = `${snap.rawDbfs.toFixed(1)} dBFS`;
    el.calSplVal.textContent = `${clamped.toFixed(1)} ${state.weighting}`;
  }

  requestAnimationFrame(renderLiveLoop);
}

// Floating modal builder (auto-closes on selection)
function openModal({ title, options, selectedValue, onSelect, extraContent = null }) {
  el.modalTitle.textContent = title;
  el.modalExtra.innerHTML = '';
  if (extraContent) {
    el.modalExtra.hidden = false;
    el.modalExtra.appendChild(extraContent);
  } else {
    el.modalExtra.hidden = true;
  }

  el.modalOptionsList.innerHTML = '';
  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `modal-opt-btn${opt.value === selectedValue ? ' selected' : ''}`;
    btn.innerHTML = `<span class="modal-opt-title">${escapeHtml(opt.title)}</span>${
      opt.subtitle ? `<span class="modal-opt-sub">${escapeHtml(opt.subtitle)}</span>` : ''
    }`;
    btn.addEventListener('click', () => {
      onSelect(opt.value);
      closeModal();
    });
    el.modalOptionsList.appendChild(btn);
  }
  el.modalBackdrop.hidden = false;
}

function closeModal() {
  el.modalBackdrop.hidden = true;
}

function openWeightingModal() {
  openModal({
    title: 'Frequency Weighting',
    selectedValue: state.weighting,
    options: WEIGHTING_MODES.map((w) => ({ value: w.id, title: w.title, subtitle: w.description })),
    onSelect: setWeighting
  });
}

function openSpeedModal() {
  openModal({
    title: 'Response Speed',
    selectedValue: state.timeWeighting,
    options: TIME_WEIGHTINGS.map((t) => ({ value: t.id, title: t.label, subtitle: t.description })),
    onSelect: setTimeWeighting
  });
}

function openScaleModal() {
  openModal({
    title: 'dB Display Scale',
    selectedValue: state.splRange.id,
    options: SPL_RANGE_PRESETS.map((s) => ({
      value: s.id,
      title: s.label,
      subtitle: `${s.minDb} to ${s.maxDb} dB vertical & horizontal display window`
    })),
    onSelect: setSplRange
  });
}

function openTargetModal() {
  const extra = document.createElement('div');
  extra.className = 'step-btn-row';
  [-5, -1, 1, 5].forEach((delta) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'step-btn';
    b.textContent = delta > 0 ? `+${delta}` : `${delta}`;
    b.addEventListener('click', () => setTargetDb(state.targetDb + delta));
    extra.appendChild(b);
  });

  openModal({
    title: 'Target SPL Threshold',
    selectedValue: state.targetDb,
    extraContent: extra,
    options: TARGET_PRESETS.map((t) => ({
      value: t,
      title: `${t} dB`,
      subtitle: t > 75 ? `Amber 75–${t} • Red ≥ ${t}` : `Speaking 65–${t} • Red ≥ ${t}`
    })),
    onSelect: setTargetDb
  });
}

function openMicModal() {
  const extra = document.createElement('button');
  extra.type = 'button';
  extra.className = 'btn-cyan full-btn';
  extra.style.marginTop = '0';
  extra.textContent = 'Open Calibration Page ›';
  extra.addEventListener('click', () => {
    closeModal();
    switchTab('calibrate');
  });

  const options =
    state.devices.length > 0
      ? state.devices.map((dev) => {
          const prof = state.allProfiles[dev.key];
          return {
            value: dev.key,
            title: dev.name,
            subtitle: prof?.isCalibrated
              ? `${dev.displayLabel} • Calibrated (${prof.offsetDb >= 0 ? '+' : ''}${prof.offsetDb.toFixed(1)} dB)`
              : `${dev.displayLabel} • Uncalibrated`
          };
        })
      : [{ value: 'default', title: 'Default Microphone', subtitle: 'Start Live Mic to enumerate devices' }];

  openModal({
    title: 'Select Input Microphone',
    selectedValue: state.activeDevice?.key || 'default',
    extraContent: extra,
    options,
    onSelect: (key) => audioManager.selectDevice(key)
  });
}

// Wire event listeners
el.tabButtons.forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
el.micPowerBtn.addEventListener('click', toggleMicPower);
el.bannerStartBtn.addEventListener('click', toggleMicPower);

el.meterMicBtn.addEventListener('click', openMicModal);
el.meterBtnWeighting.addEventListener('click', openWeightingModal);
el.meterBtnSpeed.addEventListener('click', openSpeedModal);
el.meterBtnScale.addEventListener('click', openScaleModal);
el.meterBtnTarget.addEventListener('click', openTargetModal);

document.querySelectorAll('[data-target-delta]').forEach((btn) => {
  btn.addEventListener('click', () => setTargetDb(state.targetDb + Number(btn.dataset.targetDelta)));
});

el.meterResetBtn.addEventListener('click', () => {
  dspEngine.resetStats();
  state.snapshot.minDb = 0;
  state.snapshot.maxDb = 0;
  state.snapshot.avgDb = 0;
});
el.meterOpenRtaBtn.addEventListener('click', () => switchTab('spectrum'));

el.rtaBtnBands.addEventListener('click', () => {
  openModal({
    title: 'Spectrum Band Resolution',
    selectedValue: state.octaveMode,
    options: OCTAVE_MODES.map((m) => ({ value: m.id, title: m.title, subtitle: m.description })),
    onSelect: setOctaveMode
  });
});
el.rtaBtnWeight.addEventListener('click', openWeightingModal);
el.rtaBtnScale.addEventListener('click', openScaleModal);
el.rtaBtnFft.addEventListener('click', () => {
  openModal({
    title: 'FFT Size',
    selectedValue: state.fftSize,
    options: FFT_SIZE_OPTIONS.map((f) => ({ value: f.size, title: f.label, subtitle: f.description })),
    onSelect: setFftSize
  });
});
el.rtaBtnWindow.addEventListener('click', () => {
  openModal({
    title: 'FFT Window Function',
    selectedValue: state.windowType,
    options: WINDOW_TYPES.map((w) => ({ value: w.id, title: w.label, subtitle: w.description })),
    onSelect: setWindowType
  });
});

el.rtaPeakToggleBtn.addEventListener('click', () => {
  state.peakHoldEnabled = !state.peakHoldEnabled;
  persistPrefs();
  renderStaticControls();
});
el.rtaPeakResetBtn.addEventListener('click', () => {
  dspEngine.resetPeakHold();
  state.snapshot.bands = state.snapshot.bands.map((b) => ({ ...b, peakHoldDb: b.levelDb }));
});

// RTA pointer cursor inspection
function inspectPointer(clientX) {
  const bands = state.snapshot.bands;
  if (!bands || bands.length === 0) return;
  const rect = el.rtaCanvas.getBoundingClientRect();
  const frac = Math.min(Math.max((clientX - rect.left) / Math.max(rect.width, 1), 0), 1);
  state.inspectedIndex = Math.min(Math.max(Math.round(frac * (bands.length - 1)), 0), bands.length - 1);
}
el.rtaCanvas.addEventListener('pointerdown', (e) => inspectPointer(e.clientX));
el.rtaCanvas.addEventListener('pointermove', (e) => {
  if (e.buttons > 0 || e.pointerType === 'touch') inspectPointer(e.clientX);
});

// Calibrate actions
el.calRefreshDevicesBtn.addEventListener('click', () => audioManager.refreshDevices());
el.calBtnWeighting.addEventListener('click', openWeightingModal);

document.querySelectorAll('[data-cal-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    el.calTargetInput.value = btn.dataset.calPreset;
    document.querySelectorAll('[data-cal-preset]').forEach((c) => c.classList.toggle('active', c === btn));
  });
});

el.calAutoSaveBtn.addEventListener('click', () => {
  const targetRef = Number(el.calTargetInput.value);
  if (!Number.isFinite(targetRef) || targetRef < 10 || targetRef > 160) return;
  const raw =
    state.recentRawDbfs.length > 0
      ? state.recentRawDbfs.reduce((a, b) => a + b, 0) / state.recentRawDbfs.length
      : state.snapshot.rawDbfs;
  if (!Number.isFinite(raw) || raw <= -100) {
    el.calFeedbackMsg.hidden = false;
    el.calFeedbackMsg.textContent = 'Start Live Mic and feed your reference tone before calibrating.';
    return;
  }
  const newOffset = Math.min(Math.max(targetRef - raw, 40), 160);
  const dev = state.activeDevice || { key: 'default', name: 'Default Microphone', type: 'builtin', displayLabel: 'Built-in' };
  const saved = store.saveCalibration({ device: dev, offsetDb: newOffset, referenceDb: targetRef, isCalibrated: true });
  state.allProfiles[dev.key] = saved;
  state.activeProfile = saved;
  state.pendingManualOffsetDb = saved.offsetDb;
  dspEngine.resetStats();
  el.calFeedbackMsg.hidden = false;
  el.calFeedbackMsg.textContent = `Saved calibration for ${dev.name}: ${saved.offsetDb >= 0 ? '+' : ''}${saved.offsetDb.toFixed(1)} dB`;
  renderStaticControls();
  renderDeviceList();
});

el.calOffsetSlider.addEventListener('input', () => {
  state.pendingManualOffsetDb = Number(el.calOffsetSlider.value);
  renderStaticControls();
});

el.calNudgeDown.addEventListener('click', () => {
  state.pendingManualOffsetDb = Math.max(40, Math.round((state.pendingManualOffsetDb - 0.1) * 10) / 10);
  renderStaticControls();
});
el.calNudgeUp.addEventListener('click', () => {
  state.pendingManualOffsetDb = Math.min(160, Math.round((state.pendingManualOffsetDb + 0.1) * 10) / 10);
  renderStaticControls();
});

el.calManualSaveBtn.addEventListener('click', () => {
  const dev = state.activeDevice || { key: 'default', name: 'Default Microphone', type: 'builtin', displayLabel: 'Built-in' };
  const saved = store.saveCalibration({
    device: dev,
    offsetDb: state.pendingManualOffsetDb,
    referenceDb: state.activeProfile?.referenceDb ?? null,
    isCalibrated: true
  });
  state.allProfiles[dev.key] = saved;
  state.activeProfile = saved;
  dspEngine.resetStats();
  renderStaticControls();
  renderDeviceList();
});

el.calResetBtn.addEventListener('click', () => {
  const dev = state.activeDevice || { key: 'default', name: 'Default Microphone', type: 'builtin', displayLabel: 'Built-in' };
  store.resetProfile(dev);
  delete state.allProfiles[dev.key];
  state.activeProfile = store.getProfile(dev);
  state.pendingManualOffsetDb = DEFAULT_UNPROCESSED_OFFSET_DB;
  dspEngine.resetStats();
  renderStaticControls();
  renderDeviceList();
});

el.modalCloseBtn.addEventListener('click', closeModal);
el.modalBackdrop.addEventListener('click', (e) => {
  if (e.target === el.modalBackdrop) closeModal();
});
window.addEventListener('resize', () => {
  if (state.activeTab === 'chart') renderReferenceChart();
});

// Register PWA service worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Access Gate initialization
const gateEl = document.getElementById('access-gate');
const appShellEl = document.getElementById('app');
const gateForm = document.getElementById('access-gate-form');
const gateEmailInput = document.getElementById('access-email-input');
const gateInput = document.getElementById('access-code-input');
const gateError = document.getElementById('access-gate-error');
const aboutTesterEmailEl = document.getElementById('about-tester-email');
const lockAppBtn = document.getElementById('lock-app-btn');

let loopStarted = false;

function unlockApp(email = '') {
  const activeEmail = email || getUnlockedEmail();
  if (aboutTesterEmailEl) {
    if (activeEmail) {
      aboutTesterEmailEl.hidden = false;
      aboutTesterEmailEl.textContent = `Unlocked for tester: ${activeEmail}`;
    } else {
      aboutTesterEmailEl.hidden = true;
    }
  }
  gateEl.hidden = true;
  appShellEl.hidden = false;
  gateError.hidden = true;
  renderStaticControls();
  renderDeviceList();
  renderReferenceChart();
  if (!loopStarted) {
    loopStarted = true;
    requestAnimationFrame(renderLiveLoop);
  }
}

function lockApp() {
  clearGateUnlocked();
  audioManager.stop().catch(() => {});
  appShellEl.hidden = true;
  gateEl.hidden = false;
  gateInput.value = '';
  gateError.hidden = true;
  if (gateEmailInput) gateEmailInput.focus();
}

async function handleGateSubmit(evt) {
  if (evt) evt.preventDefault();
  try {
    const email = gateEmailInput ? gateEmailInput.value : '';
    if (!isValidEmail(email)) {
      gateError.textContent = 'Please enter a valid email address.';
      gateError.hidden = false;
      if (gateEmailInput) gateEmailInput.focus();
      return;
    }
    const ok = await verifyAccessCode(gateInput.value);
    if (ok) {
      markGateUnlocked(email);
      unlockApp(email);
    } else {
      gateError.textContent = 'Invalid access code. Please double-check and try again.';
      gateError.hidden = false;
      gateInput.select();
    }
  } catch (err) {
    gateError.textContent = `Unlock error: ${err?.message || 'Unable to verify code.'}`;
    gateError.hidden = false;
  }
}

gateForm.addEventListener('submit', handleGateSubmit);

if (lockAppBtn) {
  lockAppBtn.addEventListener('click', lockApp);
}

if (isGateUnlocked()) {
  unlockApp();
} else {
  gateEl.hidden = false;
  appShellEl.hidden = true;
}
