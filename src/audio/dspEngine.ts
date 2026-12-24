import { EQ_FREQUENCIES } from '@shared/autoeq';
import type { EqConfig } from '@shared/types';

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

function createRoomImpulse(ctx: AudioContext, seconds = 1.6, decay = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      // Slight early reflection comb spacing
      const early = i < rate * 0.04 && i % 431 === 0 ? 0.45 : 0;
      data[i] = ((Math.random() * 2 - 1) * 0.65 + early) * env;
    }
  }
  return impulse;
}

export class AudioDspEngine {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private preampNode: GainNode | null = null;
  private bassNode: BiquadFilterNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private fadeGain: GainNode | null = null;
  private attachedEl: HTMLAudioElement | null = null;
  private freqBuf = new Uint8Array(128);
  private prevFreqBuf = new Uint8Array(128);
  private timeBuf = new Float32Array(256);
  private currentLoudnessDb: number | null = null;
  private currentEq: EqConfig | null = null;
  private currentVolume = 0.85;

  attach(audioEl: HTMLAudioElement): void {
    if (this.attachedEl === audioEl && this.ctx) return;
    this.attachedEl = audioEl;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const source = ctx.createMediaElementSource(audioEl);
    this.source = source;

    const preamp = ctx.createGain();
    this.preampNode = preamp;

    const bass = ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.value = 95;
    bass.gain.value = 0;
    this.bassNode = bass;

    this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      if (idx === 0) f.type = 'lowshelf';
      else if (idx === EQ_FREQUENCIES.length - 1) f.type = 'highshelf';
      else {
        f.type = 'peaking';
        f.Q.value = 1.41;
      }
      f.frequency.value = freq;
      f.gain.value = 0;
      return f;
    });

    const dryGain = ctx.createGain();
    dryGain.gain.value = 1;
    this.dryGain = dryGain;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0;
    this.wetGain = wetGain;

    const convolver = ctx.createConvolver();
    convolver.buffer = createRoomImpulse(ctx);
    this.convolver = convolver;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    this.limiter = limiter;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    this.analyser = analyser;
    this.freqBuf = new Uint8Array(analyser.frequencyBinCount);
    this.prevFreqBuf = new Uint8Array(analyser.frequencyBinCount);
    this.timeBuf = new Float32Array(analyser.fftSize);

    const fadeGain = ctx.createGain();
    fadeGain.gain.value = 1;
    this.fadeGain = fadeGain;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.currentVolume;
    this.masterGain = masterGain;

    // Chain: source -> preamp -> bass -> eqFilters[0..9] -> (dry + convolver/wet) -> limiter -> analyser -> fade -> master -> destination
    source.connect(preamp);
    preamp.connect(bass);
    let tail: AudioNode = bass;
    for (const flt of this.eqFilters) {
      tail.connect(flt);
      tail = flt;
    }

    tail.connect(dryGain);
    tail.connect(convolver);
    convolver.connect(wetGain);

    dryGain.connect(limiter);
    wetGain.connect(limiter);
    limiter.connect(analyser);
    analyser.connect(fadeGain);
    fadeGain.connect(masterGain);
    masterGain.connect(ctx.destination);

    if (this.currentEq) {
      this.applyEq(this.currentEq, this.currentLoudnessDb);
    }
  }

  async resume(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  setVolume(vol01: number): void {
    const clamped = Math.max(0, Math.min(1, vol01));
    this.currentVolume = clamped;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.015);
    }
  }

  setLoudnessDb(loudnessDb: number | null): void {
    this.currentLoudnessDb = loudnessDb;
    if (this.currentEq) {
      this.applyEq(this.currentEq, loudnessDb);
    }
  }

  applyEq(eq: EqConfig, loudnessDb: number | null = this.currentLoudnessDb): void {
    this.currentEq = eq;
    this.currentLoudnessDb = loudnessDb;

    if (this.attachedEl) {
      const rate = Math.max(0.5, Math.min(2.0, eq.playbackRate || 1.0));
      this.attachedEl.playbackRate = rate;
      const elWithPitch = this.attachedEl as HTMLAudioElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      if ('preservesPitch' in elWithPitch) elWithPitch.preservesPitch = eq.preservesPitch;
      if ('webkitPreservesPitch' in elWithPitch) elWithPitch.webkitPreservesPitch = eq.preservesPitch;
    }

    if (!this.ctx || !this.preampNode || !this.bassNode || !this.dryGain || !this.wetGain) return;
    const now = this.ctx.currentTime;

    let totalPreampDb = eq.enabled ? eq.preampDb : 0;
    if (eq.loudnessNormalize && loudnessDb != null && Number.isFinite(loudnessDb)) {
      // Normalize relative to YouTube's 0 dB loudness reference, clamped safely
      const comp = Math.max(-7, Math.min(3.5, -loudnessDb * 0.7));
      totalPreampDb += comp;
    }
    this.preampNode.gain.setTargetAtTime(dbToGain(totalPreampDb), now, 0.02);

    this.bassNode.gain.setTargetAtTime(eq.bassWarmthDb || 0, now, 0.02);

    for (let i = 0; i < this.eqFilters.length; i++) {
      const targetGain = eq.enabled ? eq.bands[i] ?? 0 : 0;
      this.eqFilters[i].gain.setTargetAtTime(targetGain, now, 0.02);
    }

    const wet = Math.max(0, Math.min(0.65, eq.roomWet || 0));
    this.wetGain.gain.setTargetAtTime(wet, now, 0.03);
    this.dryGain.gain.setTargetAtTime(1 - wet * 0.35, now, 0.03);
  }

  triggerFadeIn(durationSec: number): void {
    if (!this.fadeGain || !this.ctx || durationSec <= 0) return;
    const now = this.ctx.currentTime;
    this.fadeGain.gain.cancelScheduledValues(now);
    this.fadeGain.gain.setValueAtTime(0.05, now);
    this.fadeGain.gain.linearRampToValueAtTime(1.0, now + Math.min(4, durationSec));
  }

  setFadeFactor(factor01: number): void {
    if (!this.fadeGain || !this.ctx) return;
    this.fadeGain.gain.setTargetAtTime(Math.max(0.02, Math.min(1, factor01)), this.ctx.currentTime, 0.05);
  }

  getSpectrumBars(barCount = 32): number[] {
    if (!this.analyser) return new Array<number>(barCount).fill(0);
    this.analyser.getByteFrequencyData(this.freqBuf);
    const usable = Math.min(this.freqBuf.length, 96);
    const out: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const start = Math.floor((i / barCount) * usable);
      const end = Math.max(start + 1, Math.floor(((i + 1) / barCount) * usable));
      let sum = 0;
      for (let j = start; j < end; j++) sum += this.freqBuf[j];
      out.push(sum / ((end - start) * 255));
    }
    return out;
  }

  sampleLiveMoodFrame(): {
    energy: number;
    bassShare: number;
    brightShare: number;
    flux: number;
    levelDb: number;
  } | null {
    if (!this.analyser || !this.ctx) return null;
    this.analyser.getByteFrequencyData(this.freqBuf);
    this.analyser.getFloatTimeDomainData(this.timeBuf);

    let sq = 0;
    for (let i = 0; i < this.timeBuf.length; i++) {
      sq += this.timeBuf[i] * this.timeBuf[i];
    }
    const rms = Math.sqrt(sq / this.timeBuf.length);
    const levelDb = rms > 1e-6 ? 20 * Math.log10(rms) : -60;

    // Bin resolution = sampleRate / fftSize (~187 Hz per bin at 48kHz / 256)
    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    let totalSpec = 0;
    let bassSpec = 0;
    let brightSpec = 0;
    let flux = 0;

    for (let i = 1; i < this.freqBuf.length; i++) {
      const mag = this.freqBuf[i] / 255;
      const prev = this.prevFreqBuf[i] / 255;
      const hz = i * binHz;
      totalSpec += mag;
      if (hz <= 380) bassSpec += mag;
      if (hz >= 2600) brightSpec += mag;
      if (mag > prev) flux += mag - prev;
      this.prevFreqBuf[i] = this.freqBuf[i];
    }

    const energy = Math.min(1, rms * 2.4 + (totalSpec / this.freqBuf.length) * 0.65);
    const bassShare = totalSpec > 0.01 ? bassSpec / totalSpec : 0.25;
    const brightShare = totalSpec > 0.01 ? brightSpec / totalSpec : 0.25;
    const normFlux = flux / Math.max(1, this.freqBuf.length * 0.28);

    return {
      energy: Math.max(0, Math.min(1, energy)),
      bassShare: Math.max(0, Math.min(1, bassShare)),
      brightShare: Math.max(0, Math.min(1, brightShare)),
      flux: Math.max(0, Math.min(1, normFlux)),
      levelDb,
    };
  }
}

export const audioDsp = new AudioDspEngine();
