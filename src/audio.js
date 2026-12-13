import { classifyInputDevice } from './models.js';

export class WebAudioCaptureManager {
  constructor({ initialSelectedKey = null, onSamples, onDevicesUpdated, onStatusChange } = {}) {
    this.selectedKey = initialSelectedKey;
    this.onSamples = onSamples || (() => {});
    this.onDevicesUpdated = onDevicesUpdated || (() => {});
    this.onStatusChange = onStatusChange || (() => {});

    this.audioCtx = null;
    this.stream = null;
    this.sourceNode = null;
    this.workletNode = null;
    this.scriptNode = null;
    this.silentGain = null;
    this.wakeLock = null;
    this.isRunning = false;
    this.devices = [];
    this.activeDevice = null;

    this._onDeviceChange = () => this.refreshDevices();
    this._onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && this.isRunning) {
        this.#acquireWakeLock();
      }
    };
  }

  async #acquireWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      if (this.wakeLock) return;
      this.wakeLock = await navigator.wakeLock.request('screen');
      this.wakeLock.addEventListener('release', () => {
        this.wakeLock = null;
      });
    } catch {
      // Wake Lock can be denied in battery-saver or unsupported browsers
    }
  }

  async #releaseWakeLock() {
    if (!this.wakeLock) return;
    try {
      await this.wakeLock.release();
    } catch {
      // Ignore
    }
    this.wakeLock = null;
  }

  #buildDeviceObject(mediaDevice, index) {
    const key = mediaDevice.deviceId || `default-${index}`;
    const rawLabel = (mediaDevice.label || '').trim();
    const { type, displayLabel } = classifyInputDevice(rawLabel, key);
    const name = rawLabel || (index === 0 ? 'Default Microphone' : `Microphone ${index + 1}`);
    return { id: key, key, name, type, displayLabel };
  }

  async refreshDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list.filter((d) => d.kind === 'audioinput');
      this.devices = inputs.map((d, idx) => this.#buildDeviceObject(d, idx));

      let active = null;
      if (this.stream) {
        const track = this.stream.getAudioTracks()[0];
        const settings = track && track.getSettings ? track.getSettings() : {};
        const trackId = settings.deviceId;
        if (trackId) {
          active = this.devices.find((d) => d.key === trackId) || null;
        }
        if (!active && track && track.label) {
          active = this.devices.find((d) => d.name === track.label) || null;
        }
      }
      if (!active && this.selectedKey) {
        active = this.devices.find((d) => d.key === this.selectedKey) || null;
      }
      if (!active && this.devices.length > 0) {
        active = this.devices[0];
      }
      this.activeDevice = active;
      this.onDevicesUpdated(this.devices, this.activeDevice);
    } catch {
      // Ignore enumeration failure before permission
    }
  }

  async start(preferredKey = null) {
    if (preferredKey) this.selectedKey = preferredKey;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Web Audio microphone capture is unavailable in this browser/context (HTTPS required).');
    }

    await this.stop();

    const baseAudio = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    };

    let stream = null;
    if (this.selectedKey && this.selectedKey !== 'default') {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { ...baseAudio, deviceId: { exact: this.selectedKey } },
          video: false
        });
      } catch {
        // Saved device disconnected or blocked by Safari — fall back to default
        this.selectedKey = null;
      }
    }
    if (!stream) {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: baseAudio,
        video: false
      });
    }
    this.stream = stream;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioCtx({ latencyHint: 'interactive' });
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    this.sourceNode = this.audioCtx.createMediaStreamSource(this.stream);
    this.silentGain = this.audioCtx.createGain();
    this.silentGain.gain.value = 0;

    let workletReady = false;
    if (this.audioCtx.audioWorklet) {
      try {
        await this.audioCtx.audioWorklet.addModule('./src/worklet-processor.js?v=7');
        this.workletNode = new AudioWorkletNode(this.audioCtx, 'boothmeter-processor');
        this.workletNode.port.onmessage = (evt) => {
          if (this.isRunning && evt.data && evt.data.length) {
            this.onSamples(evt.data, this.audioCtx.sampleRate);
          }
        };
        this.sourceNode.connect(this.workletNode);
        this.workletNode.connect(this.silentGain);
        this.silentGain.connect(this.audioCtx.destination);
        workletReady = true;
      } catch {
        workletReady = false;
      }
    }

    if (!workletReady) {
      this.scriptNode = this.audioCtx.createScriptProcessor(2048, 1, 1);
      this.scriptNode.onaudioprocess = (evt) => {
        if (!this.isRunning) return;
        const ch = evt.inputBuffer.getChannelData(0);
        if (ch && ch.length) {
          this.onSamples(new Float32Array(ch), this.audioCtx.sampleRate);
        }
      };
      this.sourceNode.connect(this.scriptNode);
      this.scriptNode.connect(this.silentGain);
      this.silentGain.connect(this.audioCtx.destination);
    }

    this.isRunning = true;
    navigator.mediaDevices.addEventListener('devicechange', this._onDeviceChange);
    document.addEventListener('visibilitychange', this._onVisibilityChange);

    await this.refreshDevices();
    await this.#acquireWakeLock();
    this.onStatusChange({ running: true, sampleRate: this.audioCtx.sampleRate, error: null });
  }

  async selectDevice(key) {
    this.selectedKey = key;
    if (this.isRunning) {
      await this.start(key);
    } else {
      await this.refreshDevices();
    }
  }

  async stop() {
    this.isRunning = false;
    if (navigator.mediaDevices) {
      navigator.mediaDevices.removeEventListener('devicechange', this._onDeviceChange);
    }
    document.removeEventListener('visibilitychange', this._onVisibilityChange);

    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {}
      this.workletNode = null;
    }
    if (this.scriptNode) {
      try {
        this.scriptNode.onaudioprocess = null;
        this.scriptNode.disconnect();
      } catch {}
      this.scriptNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }
    if (this.silentGain) {
      try {
        this.silentGain.disconnect();
      } catch {}
      this.silentGain = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      try {
        await this.audioCtx.close();
      } catch {}
      this.audioCtx = null;
    }
    await this.#releaseWakeLock();
    this.onStatusChange({ running: false, sampleRate: 48000, error: null });
  }
}
