import { EQ_FREQUENCIES } from '@shared/autoeq';
import type {
  EqConfig,
  LoudnessTargetLufs,
  SoundStylePresetId,
  SpeakerProfileId,
  StemMode,
} from '@shared/types';

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

function createRoomImpulse(ctx: AudioContext, seconds = 1.9, decay = 2.4): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const early = i < rate * 0.045 && i % 431 === 0 ? 0.45 : 0;
      data[i] = ((Math.random() * 2 - 1) * 0.65 + early) * env;
    }
  }
  return impulse;
}

export interface SoundStyleDefinition {
  id: SoundStylePresetId;
  nameId: string;
  nameEn: string;
  descId: string;
  descEn: string;
  bands: number[];
  preampDb: number;
  bassWarmthDb: number;
  roomWet: number;
  playbackRate: number;
  preservesPitch: boolean;
  spatial8D?: boolean;
  lofiFilter?: boolean;
}

export const SOUND_STYLE_PRESETS: SoundStyleDefinition[] = [
  {
    id: 'asli',
    nameId: 'Asli',
    nameEn: 'Original',
    descId: 'Tanpa efek',
    descEn: 'No audio coloration',
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    preampDb: 0,
    bassWarmthDb: 0,
    roomWet: 0,
    playbackRate: 1.0,
    preservesPitch: true,
  },
  {
    id: 'bass_tebal',
    nameId: 'Bass tebal',
    nameEn: 'Deep Bass',
    descId: 'Bass lebih kuat, vokal tetap jelas',
    descEn: 'Deeper sub-bass while keeping vocals clear',
    bands: [5.5, 4.5, 3.0, 0.5, -0.5, 0.5, 1.5, 1.0, 0.5, 0],
    preampDb: -2.0,
    bassWarmthDb: 3.5,
    roomWet: 0,
    playbackRate: 1.0,
    preservesPitch: true,
  },
  {
    id: 'jernih',
    nameId: 'Jernih',
    nameEn: 'Clear Vocal',
    descId: 'Vokal dan instrumen lebih jelas',
    descEn: 'Crisp vocals and articulate presence',
    bands: [-1.0, -0.5, 0, 0.5, 1.5, 2.5, 3.5, 3.0, 2.5, 1.5],
    preampDb: -1.5,
    bassWarmthDb: 0,
    roomWet: 0,
    playbackRate: 1.0,
    preservesPitch: true,
  },
  {
    id: 'lirih',
    nameId: 'Lirih',
    nameEn: 'Quiet Listening',
    descId: 'Detail tetap jelas di volume rendah',
    descEn: 'Loudness contour so details shine at low volume',
    bands: [4.0, 3.0, 1.5, 0, -0.5, 0, 1.5, 2.5, 3.5, 3.0],
    preampDb: -1.5,
    bassWarmthDb: 2.0,
    roomWet: 0,
    playbackRate: 1.0,
    preservesPitch: true,
  },
  {
    id: 'konser',
    nameId: 'Konser',
    nameEn: 'Concert Hall',
    descId: 'Reverb aula besar yang luas',
    descEn: 'Spacious live concert hall ambience',
    bands: [2.5, 2.0, 1.0, 0, 0.5, 1.0, 1.5, 2.5, 3.0, 2.0],
    preampDb: -2.0,
    bassWarmthDb: 1.5,
    roomWet: 0.42,
    playbackRate: 1.0,
    preservesPitch: true,
  },
  {
    id: 'keliling',
    nameId: '8D',
    nameEn: '8D Surround',
    descId: 'Suara berputar, pakai headphone',
    descEn: 'Rotating 8D spatial audio best with headphones',
    bands: [2.0, 1.5, 0.5, 0, 0, 0.5, 1.5, 2.0, 2.0, 1.5],
    preampDb: -1.5,
    bassWarmthDb: 1.0,
    roomWet: 0.34,
    playbackRate: 1.0,
    preservesPitch: true,
    spatial8D: true,
  },
  {
    id: 'lofi',
    nameId: 'Lo-fi',
    nameEn: 'Lo-Fi Tape',
    descId: 'Efek kaset hangat dan tenang',
    descEn: 'Warm vintage cassette tone',
    bands: [-4.0, 1.5, 3.0, 2.5, 1.0, -1.5, -3.5, -6.0, -8.5, -10.0],
    preampDb: -1.0,
    bassWarmthDb: 2.0,
    roomWet: 0.22,
    playbackRate: 0.96,
    preservesPitch: false,
    lofiFilter: true,
  },
  {
    id: 'slowed_reverb',
    nameId: 'Slowed + reverb',
    nameEn: 'Slowed + Reverb',
    descId: 'Tempo lebih lambat dengan gema hangat',
    descEn: 'Slower tempo, deeper pitch, lush hall reverb',
    bands: [2.5, 2.0, 1.0, 0.5, 0, -0.5, -0.5, 0, 0.5, 0],
    preampDb: -1.5,
    bassWarmthDb: 2.0,
    roomWet: 0.48,
    playbackRate: 0.85,
    preservesPitch: false,
  },
  {
    id: 'sped_up',
    nameId: 'Sped up',
    nameEn: 'Sped Up',
    descId: 'Tempo dan nada lebih tinggi',
    descEn: 'Upbeat faster tempo and brighter pitch',
    bands: [1.0, 1.0, 0.5, 0, 0.5, 1.0, 1.5, 2.0, 1.5, 1.0],
    preampDb: -1.0,
    bassWarmthDb: 0.5,
    roomWet: 0.05,
    playbackRate: 1.18,
    preservesPitch: false,
  },
  {
    id: 'nightcore',
    nameId: 'Nightcore',
    nameEn: 'Nightcore',
    descId: 'Tempo dan nada paling tinggi & energik',
    descEn: 'High-energy fast tempo with sparkling highs',
    bands: [1.5, 1.5, 0.5, -0.5, 0.5, 1.5, 2.5, 3.5, 3.0, 2.5],
    preampDb: -1.5,
    bassWarmthDb: 1.0,
    roomWet: 0.08,
    playbackRate: 1.28,
    preservesPitch: false,
  },
];

export interface SpeakerProfileDefinition {
  id: SpeakerProfileId;
  nameId: string;
  nameEn: string;
  descId: string;
  descEn: string;
  bandsOffset: number[];
}

export const SPEAKER_PROFILES: SpeakerProfileDefinition[] = [
  {
    id: 'none',
    nameId: 'Bawaan',
    nameEn: 'Default',
    descId: 'Tanpa koreksi perangkat tambahan',
    descEn: 'No device compensation',
    bandsOffset: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: 'laptop_speaker',
    nameId: 'Speaker laptop',
    nameEn: 'Laptop Speakers',
    descId: 'Vokal lebih jelas, kurangi dengung bodi',
    descEn: 'Clearer vocals and reduced chassis muddiness',
    bandsOffset: [-3.0, -1.5, 1.5, 1.0, 0.5, 2.0, 2.5, 2.0, 1.0, 0],
  },
  {
    id: 'earphone',
    nameId: 'Earphone bawaan',
    nameEn: 'Standard Earbuds',
    descId: 'Bass lebih kuat & suara lebih penuh',
    descEn: 'Richer low end for loose earbuds',
    bandsOffset: [4.5, 3.5, 2.0, 0.5, 0, 0.5, 1.0, 0.5, 1.0, 1.5],
  },
  {
    id: 'street',
    nameId: 'Di jalan',
    nameEn: 'On the Go',
    descId: 'Vokal tetap jelas di tempat ramai',
    descEn: 'Voice clarity in noisy environments',
    bandsOffset: [2.5, 1.5, -1.0, 0, 1.5, 3.0, 3.5, 2.5, 1.0, 0],
  },
  {
    id: 'talk',
    nameId: 'Obrolan',
    nameEn: 'Podcast & Speech',
    descId: 'Fokus suara manusia & podcast',
    descEn: 'Focused vocal clarity for speech & podcasts',
    bandsOffset: [-5.0, -4.0, -2.0, 1.0, 2.5, 3.5, 3.0, 1.5, -1.0, -2.0],
  },
  {
    id: 'long_hours',
    nameId: 'Dengar lama',
    nameEn: 'Long Listening',
    descId: 'Suara lebih lembut agar telinga tidak lelah',
    descEn: 'Smooth anti-fatigue curve for long sessions',
    bandsOffset: [1.0, 1.0, 0.5, 0.5, 0, -0.5, -1.5, -2.5, -3.0, -2.5],
  },
  {
    id: 'old_recordings',
    nameId: 'Rekaman lama',
    nameEn: 'Vintage Recordings',
    descId: 'Rekaman lama terdengar lebih jernih',
    descEn: 'Restores warmth and clarity on older masters',
    bandsOffset: [2.0, 2.5, 1.0, -1.0, -0.5, 1.0, 2.0, 2.5, 1.5, -2.0],
  },
];

export class AudioDspEngine {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private preampNode: GainNode | null = null;
  private bassNode: BiquadFilterNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private lofiLowpass: BiquadFilterNode | null = null;
  private stemHighpass: BiquadFilterNode | null = null;
  private stemVocalNotch: BiquadFilterNode | null = null;
  private stemVocalBand: BiquadFilterNode | null = null;
  private pannerNode: StereoPannerNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private fadeGain: GainNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private attachedEl: HTMLAudioElement | null = null;
  private freqBuf = new Uint8Array(128);
  private prevFreqBuf = new Uint8Array(128);
  private timeBuf = new Float32Array(256);
  private currentLoudnessDb: number | null = null;
  private currentEq: EqConfig | null = null;
  private currentVolume = 0.85;
  private compareDryActive = false;
  private spatial8DTimer: number | null = null;
  private spatialPhase = 0;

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

    const lofiLowpass = ctx.createBiquadFilter();
    lofiLowpass.type = 'lowpass';
    lofiLowpass.frequency.value = 22000;
    lofiLowpass.Q.value = 0.7;
    this.lofiLowpass = lofiLowpass;

    const stemHighpass = ctx.createBiquadFilter();
    stemHighpass.type = 'highpass';
    stemHighpass.frequency.value = 20;
    stemHighpass.Q.value = 0.7;
    this.stemHighpass = stemHighpass;

    const stemVocalNotch = ctx.createBiquadFilter();
    stemVocalNotch.type = 'peaking';
    stemVocalNotch.frequency.value = 1650;
    stemVocalNotch.Q.value = 0.85;
    stemVocalNotch.gain.value = 0;
    this.stemVocalNotch = stemVocalNotch;

    const stemVocalBand = ctx.createBiquadFilter();
    stemVocalBand.type = 'lowpass';
    stemVocalBand.frequency.value = 22000;
    stemVocalBand.Q.value = 0.7;
    this.stemVocalBand = stemVocalBand;

    const panner = ctx.createStereoPanner();
    panner.pan.value = 0;
    this.pannerNode = panner;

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

    source.connect(preamp);
    preamp.connect(bass);
    let tail: AudioNode = bass;
    for (const flt of this.eqFilters) {
      tail.connect(flt);
      tail = flt;
    }

    tail.connect(lofiLowpass);
    lofiLowpass.connect(stemHighpass);
    stemHighpass.connect(stemVocalNotch);
    stemVocalNotch.connect(stemVocalBand);
    stemVocalBand.connect(panner);

    panner.connect(dryGain);
    panner.connect(convolver);
    convolver.connect(wetGain);

    dryGain.connect(limiter);
    wetGain.connect(limiter);
    limiter.connect(analyser);
    analyser.connect(fadeGain);
    fadeGain.connect(masterGain);
    masterGain.connect(ctx.destination);
    try {
      const dest = ctx.createMediaStreamDestination();
      masterGain.connect(dest);
      this.mediaDest = dest;
    } catch {
      this.mediaDest = null;
    }

    if (this.currentEq) {
      this.applyEq(this.currentEq, this.currentLoudnessDb);
    }
  }

  getOutputMediaStream(): MediaStream | null {
    return this.mediaDest?.stream ?? null;
  }

  async resume(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  async setOutputDevice(deviceId: string): Promise<boolean> {
    try {
      const targetId = deviceId === 'default' ? '' : deviceId;
      if (this.ctx && 'setSinkId' in this.ctx) {
        await (this.ctx as AudioContext & { setSinkId: (id: string) => Promise<void> }).setSinkId(targetId);
        return true;
      }
      if (this.attachedEl && 'setSinkId' in this.attachedEl) {
        await (this.attachedEl as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> }).setSinkId(targetId);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  setCompareDryBypass(active: boolean): void {
    this.compareDryActive = active;
    if (this.currentEq) {
      this.applyEq(this.currentEq, this.currentLoudnessDb);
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

  private setSpatial8D(enabled: boolean): void {
    if (!enabled) {
      if (this.spatial8DTimer !== null) {
        window.clearInterval(this.spatial8DTimer);
        this.spatial8DTimer = null;
      }
      if (this.pannerNode && this.ctx) {
        this.pannerNode.pan.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }
    if (this.spatial8DTimer !== null) return;
    this.spatial8DTimer = window.setInterval(() => {
      if (!this.pannerNode || !this.ctx || this.compareDryActive) return;
      this.spatialPhase = (this.spatialPhase + 0.065) % (Math.PI * 2);
      const panVal = Math.sin(this.spatialPhase) * 0.78;
      this.pannerNode.pan.setTargetAtTime(panVal, this.ctx.currentTime, 0.06);
    }, 60);
  }

  applyEq(eq: EqConfig, loudnessDb: number | null = this.currentLoudnessDb): void {
    this.currentEq = eq;
    this.currentLoudnessDb = loudnessDb;

    const bypass = this.compareDryActive;
    const styleDef = SOUND_STYLE_PRESETS.find((s) => s.id === eq.soundStyle);
    const speakerDef = SPEAKER_PROFILES.find((p) => p.id === (eq.speakerProfile ?? 'none'));
    const stemMode: StemMode = bypass ? 'full' : eq.stemMode ?? 'full';

    if (this.attachedEl) {
      const baseRate = Math.max(0.5, Math.min(2.0, eq.playbackRate || 1.0));
      const pitchSemi = eq.pitchSemitones ?? 0;
      const hasPitchShift = Math.abs(pitchSemi) > 0.01;
      const effectiveRate = bypass
        ? 1.0
        : hasPitchShift && Math.abs(baseRate - 1.0) < 0.01
          ? Math.max(0.5, Math.min(2.0, Math.pow(2, pitchSemi / 12)))
          : baseRate;
      this.attachedEl.playbackRate = effectiveRate;
      const elWithPitch = this.attachedEl as HTMLAudioElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      const preserve = bypass ? true : hasPitchShift ? false : eq.preservesPitch;
      if ('preservesPitch' in elWithPitch) elWithPitch.preservesPitch = preserve;
      if ('webkitPreservesPitch' in elWithPitch) elWithPitch.webkitPreservesPitch = preserve;
    }

    if (!this.ctx || !this.preampNode || !this.bassNode || !this.dryGain || !this.wetGain) return;
    const now = this.ctx.currentTime;

    let totalPreampDb = !bypass && eq.enabled ? eq.preampDb : 0;
    if (eq.loudnessNormalize) {
      const targetLufs: LoudnessTargetLufs = eq.loudnessTargetLufs ?? -16;
      // Offset relative to -14 LUFS baseline
      const targetOffsetDb = (targetLufs - -14) * 0.55;
      totalPreampDb += targetOffsetDb;
      if (loudnessDb != null && Number.isFinite(loudnessDb)) {
        const comp = Math.max(-7, Math.min(3.5, -loudnessDb * 0.7));
        totalPreampDb += comp;
      }
    }
    this.preampNode.gain.setTargetAtTime(dbToGain(totalPreampDb), now, 0.02);

    this.bassNode.gain.setTargetAtTime(bypass ? 0 : eq.bassWarmthDb || 0, now, 0.02);

    for (let i = 0; i < this.eqFilters.length; i++) {
      const eqGain = !bypass && eq.enabled ? eq.bands[i] ?? 0 : 0;
      const spkOffset = !bypass && speakerDef ? speakerDef.bandsOffset[i] ?? 0 : 0;
      const clamped = Math.max(-14, Math.min(14, eqGain + spkOffset));
      this.eqFilters[i].gain.setTargetAtTime(clamped, now, 0.02);
    }

    // Lo-fi tape warmth low-pass filter
    if (this.lofiLowpass) {
      const isLofi = !bypass && Boolean(styleDef?.lofiFilter);
      this.lofiLowpass.frequency.setTargetAtTime(isLofi ? 3800 : 22000, now, 0.04);
    }

    // Real-time Stem isolation / vocal / karaoke / bass-cut filter matrix
    if (this.stemHighpass && this.stemVocalNotch && this.stemVocalBand) {
      if (stemMode === 'no_bass') {
        this.stemHighpass.frequency.setTargetAtTime(195, now, 0.03);
        this.stemVocalNotch.gain.setTargetAtTime(0, now, 0.03);
        this.stemVocalBand.frequency.setTargetAtTime(22000, now, 0.03);
      } else if (stemMode === 'vocal') {
        this.stemHighpass.frequency.setTargetAtTime(260, now, 0.03);
        this.stemVocalNotch.gain.setTargetAtTime(7.5, now, 0.03);
        this.stemVocalBand.frequency.setTargetAtTime(4600, now, 0.03);
      } else if (stemMode === 'music') {
        this.stemHighpass.frequency.setTargetAtTime(20, now, 0.03);
        this.stemVocalNotch.gain.setTargetAtTime(-16, now, 0.03);
        this.stemVocalBand.frequency.setTargetAtTime(22000, now, 0.03);
      } else {
        this.stemHighpass.frequency.setTargetAtTime(20, now, 0.03);
        this.stemVocalNotch.gain.setTargetAtTime(0, now, 0.03);
        this.stemVocalBand.frequency.setTargetAtTime(22000, now, 0.03);
      }
    }

    this.setSpatial8D(!bypass && Boolean(styleDef?.spatial8D));

    const wet = bypass ? 0 : Math.max(0, Math.min(0.65, eq.roomWet || 0));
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
