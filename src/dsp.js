import { formatHz } from './models.js';

const F1 = 20.598997;
const F2 = 107.65265;
const F3 = 737.86223;
const F4 = 12194.217;
const FB = 158.4893;

class Biquad {
  constructor(b0, b1, b2, a1, a2) {
    this.b0 = b0;
    this.b1 = b1;
    this.b2 = b2;
    this.a1 = a1;
    this.a2 = a2;
    this.z1 = 0;
    this.z2 = 0;
  }

  process(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }

  reset() {
    this.z1 = 0;
    this.z2 = 0;
  }
}

function bilinearHighPass2(f0, fs) {
  const w0 = 2 * Math.PI * f0;
  const k = 2 * fs;
  const a = k + w0;
  const a0 = a * a;
  const b0 = (k * k) / a0;
  const b1 = (-2 * k * k) / a0;
  const a1 = (2 * (w0 * w0 - k * k)) / a0;
  const a2 = ((k - w0) * (k - w0)) / a0;
  return new Biquad(b0, b1, b0, a1, a2);
}

function bilinearLowPass2(f0, fs) {
  const w0 = 2 * Math.PI * f0;
  const k = 2 * fs;
  const a = k + w0;
  const a0 = a * a;
  const b0 = (w0 * w0) / a0;
  const b1 = (2 * w0 * w0) / a0;
  const a1 = (2 * (w0 * w0 - k * k)) / a0;
  const a2 = ((k - w0) * (k - w0)) / a0;
  return new Biquad(b0, b1, b0, a1, a2);
}

function bilinearRealPolesHighPass(fA, fB, fs) {
  const wA = 2 * Math.PI * fA;
  const wB = 2 * Math.PI * fB;
  const k = 2 * fs;
  const a0 = (k + wA) * (k + wB);
  const b0 = (k * k) / a0;
  const b1 = (-2 * k * k) / a0;
  const a1 = (2 * (wA * wB - k * k)) / a0;
  const a2 = ((k - wA) * (k - wB)) / a0;
  return new Biquad(b0, b1, b0, a1, a2);
}

function bilinearFirstOrderHighPass(f0, fs) {
  const w0 = 2 * Math.PI * f0;
  const k = 2 * fs;
  const a0 = k + w0;
  return new Biquad(k / a0, -k / a0, 0, (w0 - k) / a0, 0);
}

function rawGainDb(mode, f) {
  if (mode === 'dBZ') return 0;
  const fSq = f * f;
  let r;
  if (mode === 'dBC') {
    r = (F4 * F4 * fSq) / ((fSq + F1 * F1) * (fSq + F4 * F4));
  } else if (mode === 'dBB') {
    r = (F4 * F4 * fSq * f) / ((fSq + F1 * F1) * Math.sqrt(fSq + FB * FB) * (fSq + F4 * F4));
  } else {
    // dBA
    r = (F4 * F4 * fSq * fSq) /
      ((fSq + F1 * F1) * Math.sqrt((fSq + F2 * F2) * (fSq + F3 * F3)) * (fSq + F4 * F4));
  }
  return 20 * Math.log10(Math.max(r, 1e-12));
}

export class WeightingFilter {
  constructor(mode = 'dBA', sampleRateHz = 48000) {
    this.mode = mode;
    this.sampleRateHz = sampleRateHz;
    this.gainScale = Math.pow(10, -rawGainDb(mode, 1000) / 20);
    this.ref1kDb = rawGainDb(mode, 1000);
    this.sections = this.#buildSections(mode, sampleRateHz);
  }

  #buildSections(mode, fs) {
    if (mode === 'dBZ') return [];
    const nyquistSafe = fs * 0.45;
    const list = [bilinearHighPass2(F1, fs)];
    if (F4 < nyquistSafe) {
      list.push(bilinearLowPass2(F4, fs));
    }
    if (mode === 'dBA') {
      list.push(bilinearRealPolesHighPass(F2, F3, fs));
    } else if (mode === 'dBB') {
      list.push(bilinearFirstOrderHighPass(FB, fs));
    }
    return list;
  }

  processBlock(samples) {
    if (this.mode === 'dBZ' || this.sections.length === 0) {
      return samples;
    }
    const out = new Float64Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      let y = samples[i];
      for (let s = 0; s < this.sections.length; s++) {
        y = this.sections[s].process(y);
      }
      out[i] = y * this.gainScale;
    }
    return out;
  }

  reset() {
    for (const s of this.sections) s.reset();
  }

  gainDbAt(freqHz) {
    if (freqHz <= 0) return -120;
    if (this.mode === 'dBZ') return 0;
    return rawGainDb(this.mode, freqHz) - this.ref1kDb;
  }
}

export class Fft {
  static realMagnitudeSquared(samples, size, windowType = 'Hann') {
    if (!(size > 0 && (size & (size - 1)) === 0)) {
      throw new Error('FFT size must be a power of 2');
    }
    const real = new Float64Array(size);
    const imag = new Float64Array(size);
    let windowSumSq = 0;
    const count = Math.min(samples.length, size);
    const denom = Math.max(size - 1, 1);

    for (let i = 0; i < size; i++) {
      const phi = (2 * Math.PI * i) / denom;
      let w;
      switch (windowType) {
        case 'Rect':
          w = 1;
          break;
        case 'Hamming':
          w = 0.54 - 0.46 * Math.cos(phi);
          break;
        case 'Blackman-H':
          w = 0.35875 - 0.48829 * Math.cos(phi) + 0.14128 * Math.cos(2 * phi) - 0.01168 * Math.cos(3 * phi);
          break;
        case 'Flat-Top':
          w =
            0.21557895 -
            0.41663158 * Math.cos(phi) +
            0.277263158 * Math.cos(2 * phi) -
            0.083578947 * Math.cos(3 * phi) +
            0.006947368 * Math.cos(4 * phi);
          break;
        case 'Hann':
        default:
          w = 0.5 * (1 - Math.cos(phi));
          break;
      }
      windowSumSq += w * w;
      if (i < count) {
        real[i] = samples[i] * w;
      }
    }

    // Bit-reversal permutation
    let j = 0;
    for (let i = 1; i < size; i++) {
      let bit = size >> 1;
      while ((j & bit) !== 0) {
        j ^= bit;
        bit >>= 1;
      }
      j ^= bit;
      if (i < j) {
        const tmp = real[i];
        real[i] = real[j];
        real[j] = tmp;
      }
    }

    // Cooley-Tukey iterative FFT
    for (let len = 2; len <= size; len <<= 1) {
      const half = len >> 1;
      const angle = (-2 * Math.PI) / len;
      const wLenRe = Math.cos(angle);
      const wLenIm = Math.sin(angle);
      for (let i = 0; i < size; i += len) {
        let wRe = 1;
        let wIm = 0;
        for (let k = 0; k < half; k++) {
          const i1 = i + k;
          const i2 = i1 + half;
          const uRe = real[i1];
          const uIm = imag[i1];
          const vRe = real[i2] * wRe - imag[i2] * wIm;
          const vIm = real[i2] * wIm + imag[i2] * wRe;
          real[i1] = uRe + vRe;
          imag[i1] = uIm + vIm;
          real[i2] = uRe - vRe;
          imag[i2] = uIm - vIm;
          const nextWRe = wRe * wLenRe - wIm * wLenIm;
          wIm = wRe * wLenIm + wIm * wLenRe;
          wRe = nextWRe;
        }
      }
    }

    const scale = windowSumSq > 0 ? size * windowSumSq : size * size;
    const halfSize = size / 2;
    const power = new Float64Array(halfSize + 1);
    power[0] = (real[0] * real[0] + imag[0] * imag[0]) / scale;
    for (let k = 1; k < halfSize; k++) {
      power[k] = (2 * (real[k] * real[k] + imag[k] * imag[k])) / scale;
    }
    power[halfSize] = (real[halfSize] * real[halfSize] + imag[halfSize] * imag[halfSize]) / scale;
    return power;
  }
}

const ONE_OCTAVE_CENTERS = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const THIRD_OCTAVE_CENTERS = [
  20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160,
  200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600,
  2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000
];
const SIXTH_OCTAVE_CENTERS = Array.from({ length: 61 }, (_, idx) => 1000 * Math.pow(2, (idx - 34) / 6));
const FFT_DISPLAY_CENTERS = Array.from({ length: 96 }, (_, idx) => 20 * Math.pow(20000 / 20, idx / 95));

export class OctaveBandAnalyzer {
  static aggregate(powerBins, sampleRateHz, fftSize, weightingFilter, mode, offsetDb) {
    let centers;
    let halfStepExponent;
    switch (mode) {
      case '1/1':
        centers = ONE_OCTAVE_CENTERS;
        halfStepExponent = 0.5;
        break;
      case '1/6':
        centers = SIXTH_OCTAVE_CENTERS;
        halfStepExponent = 1 / 12;
        break;
      case 'FFT':
        centers = FFT_DISPLAY_CENTERS;
        halfStepExponent = 1 / 18;
        break;
      case '1/3':
      default:
        centers = THIRD_OCTAVE_CENTERS;
        halfStepExponent = 1 / 6;
        break;
    }

    const binHz = sampleRateHz / fftSize;
    const nyquist = sampleRateHz / 2;
    const maxBin = Math.max(powerBins.length - 1, 1);

    return centers.map((center) => {
      const isActive = center <= nyquist;
      const lowHz = center * Math.pow(2, -halfStepExponent);
      const highHz = center * Math.pow(2, halfStepExponent);
      const lowBin = Math.min(Math.max(Math.floor(lowHz / binHz), 1), maxBin);
      const highBin = Math.min(Math.max(Math.ceil(highHz / binHz), lowBin), maxBin);

      let sumPower = 0;
      if (isActive) {
        for (let b = lowBin; b <= highBin; b++) {
          const binFreq = b * binHz;
          if (binFreq >= lowHz && binFreq < highHz) {
            const weightGain = weightingFilter.gainDbAt(binFreq);
            const weightLinear = Math.pow(10, weightGain / 10);
            sumPower += powerBins[b] * weightLinear;
          }
        }
      }

      const rawDb = 10 * Math.log10(Math.max(sumPower, 1e-12));
      const levelDb = Math.max(rawDb, -120) + offsetDb;
      return {
        centerHz: center,
        label: formatHz(center),
        levelDb,
        peakHoldDb: levelDb,
        isActive
      };
    });
  }
}

export class DspEngine {
  constructor(sampleRateHz = 48000, fftSize = 8192) {
    this.currentFftSize = fftSize;
    this.currentSampleRate = sampleRateHz;
    this.dcPole = Math.exp((-2 * Math.PI * 2) / sampleRateHz);
    this.weightingFilter = new WeightingFilter('dBA', sampleRateHz);
    this.ringBuffer = new Float64Array(fftSize);
    this.ringWritePos = 0;
    this.samplesSinceLastFft = 0;
    this.hopSize = fftSize / 4;

    this.dcPrevX = 0;
    this.dcPrevY = 0;

    this.smoothedEnergy = 1e-12;
    this.minDb = Infinity;
    this.maxDb = -Infinity;
    this.leqEnergySum = 0;
    this.leqBlockCount = 0;

    this.lastOctaveMode = '1/3';
    this.peakHoldBands = [];
  }

  updateSampleRate(sampleRateHz) {
    if (sampleRateHz === this.currentSampleRate || !(sampleRateHz > 0)) return;
    this.currentSampleRate = sampleRateHz;
    this.dcPole = Math.exp((-2 * Math.PI * 2) / sampleRateHz);
    this.weightingFilter = new WeightingFilter(this.weightingFilter.mode, sampleRateHz);
    this.resetStats();
  }

  resetStats() {
    this.minDb = Infinity;
    this.maxDb = -Infinity;
    this.leqEnergySum = 0;
    this.leqBlockCount = 0;
    this.smoothedEnergy = 1e-12;
    this.dcPrevX = 0;
    this.dcPrevY = 0;
    this.weightingFilter.reset();
  }

  resetPeakHold() {
    this.peakHoldBands = [];
  }

  processSamples(
    samples,
    {
      weighting = 'dBA',
      tauSeconds = 1.0,
      octaveMode = '1/3',
      offsetDb = 100.0,
      fftSize = null,
      windowType = 'Hann'
    } = {}
  ) {
    const count = samples.length;
    if (count === 0) return null;

    const targetFftSize = fftSize || this.currentFftSize;
    if (
      targetFftSize !== this.currentFftSize &&
      targetFftSize > 0 &&
      (targetFftSize & (targetFftSize - 1)) === 0
    ) {
      this.currentFftSize = targetFftSize;
      this.ringBuffer = new Float64Array(targetFftSize);
      this.ringWritePos = 0;
      this.samplesSinceLastFft = 0;
      this.hopSize = targetFftSize / 4;
      this.peakHoldBands = [];
    }

    if (weighting !== this.weightingFilter.mode) {
      this.weightingFilter = new WeightingFilter(weighting, this.currentSampleRate);
      this.resetStats();
    }
    if (octaveMode !== this.lastOctaveMode) {
      this.lastOctaveMode = octaveMode;
      this.peakHoldBands = [];
    }

    const normalized = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const x = samples[i];
      const y = x - this.dcPrevX + this.dcPole * this.dcPrevY;
      this.dcPrevX = x;
      this.dcPrevY = y;
      normalized[i] = y;
    }

    const weighted = this.weightingFilter.processBlock(normalized);
    let blockEnergySum = 0;
    for (let i = 0; i < count; i++) {
      const s = weighted[i];
      blockEnergySum += s * s;
      this.ringBuffer[this.ringWritePos] = normalized[i];
      this.ringWritePos = (this.ringWritePos + 1) % this.currentFftSize;
      this.samplesSinceLastFft += 1;
    }

    const blockMeanSquare = Math.max(blockEnergySum / count, 1e-12);
    const dt = count / this.currentSampleRate;
    const alpha = 1 - Math.exp(-dt / tauSeconds);
    this.smoothedEnergy = alpha * blockMeanSquare + (1 - alpha) * this.smoothedEnergy;

    const rawDbfs = Math.max(10 * Math.log10(Math.max(this.smoothedEnergy, 1e-12)), -120);
    const currentDb = rawDbfs + offsetDb;

    if (currentDb < this.minDb) this.minDb = currentDb;
    if (currentDb > this.maxDb) this.maxDb = currentDb;
    this.leqEnergySum += blockMeanSquare;
    this.leqBlockCount += 1;
    const avgRawDbfs = Math.max(10 * Math.log10(Math.max(this.leqEnergySum / this.leqBlockCount, 1e-12)), -120);
    const avgDb = avgRawDbfs + offsetDb;

    if (this.samplesSinceLastFft < this.hopSize && this.peakHoldBands.length > 0) {
      return {
        currentDb,
        rawDbfs,
        minDb: this.minDb,
        maxDb: this.maxDb,
        avgDb,
        bands: null,
        peakFrequencyHz: null,
        peakFrequencyDb: null,
        sampleRateHz: this.currentSampleRate
      };
    }
    this.samplesSinceLastFft = 0;

    const ordered = new Float64Array(this.currentFftSize);
    const firstPart = this.currentFftSize - this.ringWritePos;
    ordered.set(this.ringBuffer.subarray(this.ringWritePos, this.currentFftSize), 0);
    if (this.ringWritePos > 0) {
      ordered.set(this.ringBuffer.subarray(0, this.ringWritePos), firstPart);
    }

    const powerBins = Fft.realMagnitudeSquared(ordered, this.currentFftSize, windowType);
    const bands = OctaveBandAnalyzer.aggregate(
      powerBins,
      this.currentSampleRate,
      this.currentFftSize,
      this.weightingFilter,
      octaveMode,
      offsetDb
    );

    if (this.peakHoldBands.length !== bands.length) {
      this.peakHoldBands = bands.map((b) => b.levelDb);
    }
    const bandsWithPeak = bands.map((band, idx) => {
      const peak = Math.max(this.peakHoldBands[idx], band.levelDb);
      this.peakHoldBands[idx] = peak;
      return { ...band, peakHoldDb: peak };
    });

    const binHz = this.currentSampleRate / this.currentFftSize;
    let bestBin = 1;
    let bestWeightedPower = -1;
    for (let b = 1; b < powerBins.length; b++) {
      const freq = b * binHz;
      const weightedP = powerBins[b] * Math.pow(10, this.weightingFilter.gainDbAt(freq) / 10);
      if (weightedP > bestWeightedPower) {
        bestWeightedPower = weightedP;
        bestBin = b;
      }
    }

    return {
      currentDb,
      rawDbfs,
      minDb: this.minDb,
      maxDb: this.maxDb,
      avgDb,
      bands: bandsWithPeak,
      peakFrequencyHz: bestBin * binHz,
      peakFrequencyDb: Math.max(10 * Math.log10(Math.max(bestWeightedPower, 1e-12)), -120) + offsetDb,
      sampleRateHz: this.currentSampleRate
    };
  }
}
