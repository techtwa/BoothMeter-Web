import { DEFAULT_UNPROCESSED_OFFSET_DB } from './models.js';

const PROFILES_KEY = 'boothmeter.profiles.v1';
const LAST_DEVICE_KEY = 'boothmeter.lastDeviceKey.v1';
const PREFS_KEY = 'boothmeter.prefs.v1';

export class CalibrationStore {
  constructor(storageBackend = null) {
    this.storage = storageBackend ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  }

  #readJson(key, fallback) {
    if (!this.storage) return fallback;
    try {
      const raw = this.storage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  #writeJson(key, val) {
    if (!this.storage) return;
    try {
      this.storage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore quota errors cleanly
    }
  }

  loadAllProfiles() {
    return this.#readJson(PROFILES_KEY, {});
  }

  getProfile(device) {
    const all = this.loadAllProfiles();
    if (all[device.key]) return all[device.key];
    return {
      deviceKey: device.key,
      deviceName: device.name,
      deviceType: device.type,
      offsetDb: DEFAULT_UNPROCESSED_OFFSET_DB,
      isCalibrated: false,
      referenceDb: null,
      updatedAtEpochMs: 0
    };
  }

  saveCalibration({ device, offsetDb, referenceDb = null, isCalibrated = true }) {
    const all = this.loadAllProfiles();
    const profile = {
      deviceKey: device.key,
      deviceName: device.name,
      deviceType: device.type,
      offsetDb,
      isCalibrated,
      referenceDb,
      updatedAtEpochMs: Date.now()
    };
    all[device.key] = profile;
    this.#writeJson(PROFILES_KEY, all);
    return profile;
  }

  resetProfile(device) {
    const all = this.loadAllProfiles();
    delete all[device.key];
    this.#writeJson(PROFILES_KEY, all);
  }

  getLastSelectedDeviceKey() {
    if (!this.storage) return null;
    try {
      return this.storage.getItem(LAST_DEVICE_KEY);
    } catch {
      return null;
    }
  }

  saveLastSelectedDeviceKey(key) {
    if (!this.storage) return;
    try {
      this.storage.setItem(LAST_DEVICE_KEY, key);
    } catch {
      // Ignore storage errors
    }
  }

  loadPrefs() {
    return {
      weighting: 'dBA',
      timeWeighting: 'SLOW',
      octaveMode: '1/3',
      fftSize: 8192,
      windowType: 'Hann',
      splRangeId: 'Standard 40–120',
      targetDb: 85,
      peakHoldEnabled: true,
      ...this.#readJson(PREFS_KEY, {})
    };
  }

  savePrefs(prefs) {
    this.#writeJson(PREFS_KEY, prefs);
  }
}
