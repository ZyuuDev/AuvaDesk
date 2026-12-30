import type { StemMode } from '@shared/types';

export type DjFxId =
  | 'hpf'
  | 'lpf'
  | 'echo'
  | 'reverb'
  | 'phaser'
  | 'gate'
  | 'riser'
  | 'high_boost'
  | 'mid_boost'
  | 'bass_boost'
  | 'vocal_boost';

export type AutoDjTransition = 'auto' | 'smooth' | 'sweep' | 'echo' | 'roll' | 'brake' | 'cut';

export interface DeckNodes {
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  stemHp: BiquadFilterNode;
  stemLp: BiquadFilterNode;
  gain: GainNode;
  analyser: AnalyserNode;
}

function encodeWavFromBuffers(left: Float32Array, right: Float32Array, sampleRate: number): Uint8Array {
  const numFrames = left.length;
  const numChannels = 2;
  const blockAlign = numChannels * 2;
  const dataSize = numFrames * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buf);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export class DjAudioEngine {
  private ctx: AudioContext | null = null;
  private deckA: DeckNodes | null = null;
  private deckB: DeckNodes | null = null;
  private masterBus: GainNode | null = null;
  private fxFilter: BiquadFilterNode | null = null;
  private fxEqLow: BiquadFilterNode | null = null;
  private fxEqMid: BiquadFilterNode | null = null;
  private fxEqHigh: BiquadFilterNode | null = null;
  private echoDelay: DelayNode | null = null;
  private echoFeedback: GainNode | null = null;
  private echoWet: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbWet: GainNode | null = null;
  private gateGain: GainNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private recDest: MediaStreamAudioDestinationNode | null = null;
  private recProcessor: ScriptProcessorNode | null = null;
  private recChunksL: Float32Array[] = [];
  private recChunksR: Float32Array[] = [];
  private isRecording = false;
  private gateTimer: number | null = null;
  private phaserTimer: number | null = null;
  private crossfade = 0.5; // 0 = full A, 1 = full B

  ensureInit(): { deckA: HTMLAudioElement; deckB: HTMLAudioElement } {
    if (this.ctx && this.deckA && this.deckB) {
      return { deckA: this.deckA.audio, deckB: this.deckB.audio };
    }
    const ctx = new AudioContext();
    this.ctx = ctx;

    const masterBus = ctx.createGain();
    masterBus.gain.value = 0.92;
    this.masterBus = masterBus;

    const fxFilter = ctx.createBiquadFilter();
    fxFilter.type = 'allpass';
    fxFilter.frequency.value = 1000;
    this.fxFilter = fxFilter;

    const fxEqLow = ctx.createBiquadFilter();
    fxEqLow.type = 'lowshelf';
    fxEqLow.frequency.value = 140;
    this.fxEqLow = fxEqLow;

    const fxEqMid = ctx.createBiquadFilter();
    fxEqMid.type = 'peaking';
    fxEqMid.frequency.value = 1200;
    fxEqMid.Q.value = 1.0;
    this.fxEqMid = fxEqMid;

    const fxEqHigh = ctx.createBiquadFilter();
    fxEqHigh.type = 'highshelf';
    fxEqHigh.frequency.value = 6000;
    this.fxEqHigh = fxEqHigh;

    const gateGain = ctx.createGain();
    gateGain.gain.value = 1;
    this.gateGain = gateGain;

    // Echo parallel wet loop
    const echoDelay = ctx.createDelay(1.0);
    echoDelay.delayTime.value = 0.375;
    const echoFeedback = ctx.createGain();
    echoFeedback.gain.value = 0.42;
    const echoWet = ctx.createGain();
    echoWet.gain.value = 0;
    this.echoDelay = echoDelay;
    this.echoFeedback = echoFeedback;
    this.echoWet = echoWet;

    // Reverb parallel wet loop
    const reverbNode = ctx.createConvolver();
    const irLen = Math.floor(ctx.sampleRate * 1.6);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.4);
      }
    }
    reverbNode.buffer = ir;
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0;
    this.reverbNode = reverbNode;
    this.reverbWet = reverbWet;

    const masterAnalyser = ctx.createAnalyser();
    masterAnalyser.fftSize = 256;
    this.masterAnalyser = masterAnalyser;

    const recDest = ctx.createMediaStreamDestination();
    this.recDest = recDest;

    // Chain: masterBus -> fxFilter -> fxEqLow -> fxEqMid -> fxEqHigh -> gateGain -> masterAnalyser -> destination
    masterBus.connect(fxFilter);
    fxFilter.connect(fxEqLow);
    fxEqLow.connect(fxEqMid);
    fxEqMid.connect(fxEqHigh);
    fxEqHigh.connect(gateGain);

    gateGain.connect(masterAnalyser);
    gateGain.connect(echoDelay);
    echoDelay.connect(echoFeedback);
    echoFeedback.connect(echoDelay);
    echoDelay.connect(echoWet);
    echoWet.connect(masterAnalyser);

    gateGain.connect(reverbNode);
    reverbNode.connect(reverbWet);
    reverbWet.connect(masterAnalyser);

    masterAnalyser.connect(ctx.destination);
    masterAnalyser.connect(recDest);

    const buildDeck = (): DeckNodes => {
      const audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.preload = 'auto';
      const source = ctx.createMediaElementSource(audio);
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 180;
      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 5000;

      const stemHp = ctx.createBiquadFilter();
      stemHp.type = 'allpass';
      const stemLp = ctx.createBiquadFilter();
      stemLp.type = 'allpass';

      const gain = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      source.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(stemHp);
      stemHp.connect(stemLp);
      stemLp.connect(gain);
      gain.connect(analyser);
      analyser.connect(masterBus);

      return { audio, source, low, mid, high, stemHp, stemLp, gain, analyser };
    };

    this.deckA = buildDeck();
    this.deckB = buildDeck();
    this.setCrossfader(0.5);
    return { deckA: this.deckA.audio, deckB: this.deckB.audio };
  }

  async resume(): Promise<void> {
    this.ensureInit();
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  getDeck(which: 'A' | 'B'): DeckNodes {
    this.ensureInit();
    return which === 'A' ? this.deckA! : this.deckB!;
  }

  setCrossfader(val: number): void {
    this.crossfade = Math.max(0, Math.min(1, val));
    if (!this.deckA || !this.deckB) return;
    // Equal-power crossfade curve
    const gainA = Math.cos(this.crossfade * Math.PI * 0.5);
    const gainB = Math.sin(this.crossfade * Math.PI * 0.5);
    this.deckA.gain.gain.value = Math.max(0.001, gainA * 1.15);
    this.deckB.gain.gain.value = Math.max(0.001, gainB * 1.15);
  }

  setDeckEq(which: 'A' | 'B', band: 'low' | 'mid' | 'high', db: number): void {
    const deck = this.getDeck(which);
    deck[band].gain.value = Math.max(-18, Math.min(12, db));
  }

  setDeckStem(which: 'A' | 'B', mode: StemMode): void {
    const deck = this.getDeck(which);
    if (mode === 'full') {
      deck.stemHp.type = 'allpass';
      deck.stemLp.type = 'allpass';
    } else if (mode === 'vocal') {
      deck.stemHp.type = 'highpass';
      deck.stemHp.frequency.value = 280;
      deck.stemLp.type = 'lowpass';
      deck.stemLp.frequency.value = 3800;
    } else if (mode === 'music') {
      deck.stemHp.type = 'notch';
      deck.stemHp.frequency.value = 1100;
      deck.stemHp.Q.value = 0.7;
      deck.stemLp.type = 'allpass';
    } else if (mode === 'no_bass') {
      deck.stemHp.type = 'highpass';
      deck.stemHp.frequency.value = 190;
      deck.stemLp.type = 'allpass';
    }
  }

  applyFxSet(activeFx: Set<DjFxId>): void {
    if (!this.ctx || !this.fxFilter || !this.fxEqLow || !this.fxEqMid || !this.fxEqHigh || !this.echoWet || !this.reverbWet || !this.gateGain) {
      return;
    }
    const now = this.ctx.currentTime;

    if (this.gateTimer) {
      window.clearInterval(this.gateTimer);
      this.gateTimer = null;
      this.gateGain.gain.setTargetAtTime(1, now, 0.03);
    }
    if (this.phaserTimer) {
      window.clearInterval(this.phaserTimer);
      this.phaserTimer = null;
    }

    if (activeFx.has('hpf')) {
      this.fxFilter.type = 'highpass';
      this.fxFilter.frequency.setTargetAtTime(920, now, 0.05);
      this.fxFilter.Q.setTargetAtTime(2.4, now, 0.05);
    } else if (activeFx.has('lpf')) {
      this.fxFilter.type = 'lowpass';
      this.fxFilter.frequency.setTargetAtTime(620, now, 0.05);
      this.fxFilter.Q.setTargetAtTime(2.6, now, 0.05);
    } else if (activeFx.has('phaser')) {
      this.fxFilter.type = 'bandpass';
      this.fxFilter.Q.value = 2.0;
      let phase = 0;
      this.phaserTimer = window.setInterval(() => {
        phase += 0.22;
        if (this.fxFilter && this.ctx) {
          this.fxFilter.frequency.setTargetAtTime(800 + Math.sin(phase) * 650, this.ctx.currentTime, 0.04);
        }
      }, 60);
    } else if (activeFx.has('riser')) {
      this.fxFilter.type = 'highpass';
      this.fxFilter.frequency.setValueAtTime(180, now);
      this.fxFilter.frequency.exponentialRampToValueAtTime(3400, now + 2.4);
      this.fxFilter.Q.setValueAtTime(4.5, now);
    } else {
      this.fxFilter.type = 'allpass';
      this.fxFilter.Q.setTargetAtTime(1, now, 0.04);
    }

    this.echoWet.gain.setTargetAtTime(activeFx.has('echo') ? 0.58 : 0, now, 0.05);
    this.reverbWet.gain.setTargetAtTime(activeFx.has('reverb') ? 0.52 : 0, now, 0.05);

    this.fxEqLow.gain.setTargetAtTime(activeFx.has('bass_boost') ? 9 : 0, now, 0.05);
    this.fxEqMid.gain.setTargetAtTime(activeFx.has('vocal_boost') ? 8 : activeFx.has('mid_boost') ? 6 : 0, now, 0.05);
    this.fxEqHigh.gain.setTargetAtTime(activeFx.has('high_boost') ? 8 : 0, now, 0.05);

    if (activeFx.has('gate')) {
      let on = true;
      this.gateTimer = window.setInterval(() => {
        on = !on;
        if (this.gateGain && this.ctx) {
          this.gateGain.gain.setTargetAtTime(on ? 1 : 0.08, this.ctx.currentTime, 0.015);
        }
      }, 125);
    }
  }

  getDeckWaveform(which: 'A' | 'B'): Uint8Array {
    const deck = which === 'A' ? this.deckA : this.deckB;
    const out = new Uint8Array(64);
    if (!deck) return out;
    deck.analyser.getByteFrequencyData(out);
    return out;
  }

  startRecording(): void {
    this.ensureInit();
    if (!this.ctx || !this.masterAnalyser || this.isRecording) return;
    this.recChunksL = [];
    this.recChunksR = [];
    const proc = this.ctx.createScriptProcessor(4096, 2, 2);
    proc.onaudioprocess = (ev) => {
      if (!this.isRecording) return;
      this.recChunksL.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
      this.recChunksR.push(new Float32Array(ev.inputBuffer.getChannelData(1)));
    };
    this.masterAnalyser.connect(proc);
    proc.connect(this.ctx.destination);
    this.recProcessor = proc;
    this.isRecording = true;
  }

  stopRecordingAndExportWav(): string | null {
    if (!this.isRecording || !this.ctx) return null;
    this.isRecording = false;
    try {
      this.recProcessor?.disconnect();
    } catch {}
    this.recProcessor = null;

    const totalLen = this.recChunksL.reduce((acc, c) => acc + c.length, 0);
    if (totalLen === 0) return null;
    const left = new Float32Array(totalLen);
    const right = new Float32Array(totalLen);
    let pos = 0;
    for (let i = 0; i < this.recChunksL.length; i++) {
      left.set(this.recChunksL[i], pos);
      right.set(this.recChunksR[i], pos);
      pos += this.recChunksL[i].length;
    }
    const wavBytes = encodeWavFromBuffers(left, right, this.ctx.sampleRate);
    return uint8ToBase64(wavBytes);
  }

  stopAll(): void {
    try {
      this.deckA?.audio.pause();
      this.deckB?.audio.pause();
    } catch {}
    if (this.gateTimer) window.clearInterval(this.gateTimer);
    if (this.phaserTimer) window.clearInterval(this.phaserTimer);
    this.gateTimer = null;
    this.phaserTimer = null;
  }
}

export const djEngine = new DjAudioEngine();

export async function trimAudioStreamToWavBase64(opts: {
  url: string;
  startSec: number;
  endSec: number;
  mode: 'full' | 'vocal' | 'music' | 'mute_middle';
  fadeInSec: number;
  fadeOutSec: number;
}): Promise<{ ok: boolean; base64?: string; durationSec?: number; error?: string }> {
  try {
    const res = await fetch(opts.url);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const ab = await res.arrayBuffer();
    const decodeCtx = new AudioContext();
    const decoded = await decodeCtx.decodeAudioData(ab.slice(0));
    await decodeCtx.close();

    const sr = decoded.sampleRate;
    const totalSec = decoded.duration;
    const sSec = Math.max(0, Math.min(totalSec - 0.5, opts.startSec));
    const eSec = Math.max(sSec + 0.5, Math.min(totalSec, opts.endSec > 0 ? opts.endSec : totalSec));
    const sIdx = Math.floor(sSec * sr);
    const eIdx = Math.floor(eSec * sr);
    const len = Math.max(1, eIdx - sIdx);

    const srcL = decoded.getChannelData(0);
    const srcR = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : srcL;

    const outL = new Float32Array(len);
    const outR = new Float32Array(len);

    for (let i = 0; i < len; i++) {
      let l = srcL[sIdx + i] || 0;
      let r = srcR[sIdx + i] || 0;

      if (opts.mode === 'music') {
        // Center-channel vocal suppression (L - R stereo cancellation)
        const diff = (l - r) * 0.72;
        l = diff;
        r = -diff;
      } else if (opts.mode === 'vocal') {
        // Mid-channel extraction (L + R)
        const mid = (l + r) * 0.5;
        l = mid;
        r = mid;
      } else if (opts.mode === 'mute_middle') {
        // Mute middle 20% section as censorship/cut demonstration
        const ratio = i / len;
        if (ratio > 0.4 && ratio < 0.6) {
          l = 0;
          r = 0;
        }
      }

      // Fade in / Fade out envelopes
      const secFromStart = i / sr;
      const secFromEnd = (len - i) / sr;
      let env = 1;
      if (opts.fadeInSec > 0 && secFromStart < opts.fadeInSec) {
        env *= secFromStart / opts.fadeInSec;
      }
      if (opts.fadeOutSec > 0 && secFromEnd < opts.fadeOutSec) {
        env *= secFromEnd / opts.fadeOutSec;
      }
      outL[i] = l * env;
      outR[i] = r * env;
    }

    const wav = encodeWavFromBuffers(outL, outR, sr);
    return { ok: true, base64: uint8ToBase64(wav), durationSec: len / sr };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Gagal memproses audio.' };
  }
}
