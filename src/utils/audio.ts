// Audio utilities for 16kHz PCM mic capture and gapless 24kHz PCM playback

export function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function downsampleFloat32(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number
): Float32Array {
  if (inputSampleRate === targetSampleRate) return input;
  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i++) {
      accum += input[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function computeRmsLevel(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return Math.min(1, rms * 4.5);
}

/**
 * Gapless 24kHz PCM16 audio output scheduler with instant barge-in cancellation
 */
export class PcmAudioPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private muted = false;
  private onSpeakingChange?: (speaking: boolean) => void;

  constructor(onSpeakingChange?: (speaking: boolean) => void) {
    this.onSpeakingChange = onSpeakingChange;
  }

  public async ensureContext(): Promise<AudioContext> {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioContext({ sampleRate: 24000 });
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : 1;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
    }
  }

  public async enqueuePcm24kBase64(base64Data: string) {
    if (!base64Data) return;
    try {
      const ctx = await this.ensureContext();
      if (!this.gainNode) return;

      const binary = atob(base64Data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const pcm16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
      if (pcm16.length === 0) return;

      const float32 = new Float32Array(pcm16.length);
      for (let i = 0; i < pcm16.length; i++) {
        float32[i] = pcm16[i] / 32768.0;
      }

      const buffer = ctx.createBuffer(1, float32.length, 24000);
      buffer.getChannelData(0).set(float32);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.gainNode);

      const now = ctx.currentTime;
      if (this.nextStartTime < now + 0.02) {
        this.nextStartTime = now + 0.03;
      }

      const startTime = this.nextStartTime;
      this.nextStartTime += buffer.duration;

      this.activeSources.add(source);
      if (this.activeSources.size === 1) {
        this.onSpeakingChange?.(true);
      }

      source.onended = () => {
        this.activeSources.delete(source);
        if (this.activeSources.size === 0) {
          this.onSpeakingChange?.(false);
        }
      };

      source.start(startTime);
    } catch (err) {
      console.error('PCM audio playback error:', err);
    }
  }

  public interrupt() {
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.onSpeakingChange?.(false);
  }

  public async playCueTone(kind: 'alert' | 'timer' | 'scan') {
    if (this.muted) return;
    try {
      const ctx = await this.ensureContext();
      if (!this.gainNode) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = kind === 'alert' ? 'triangle' : 'sine';
      if (kind === 'alert') {
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(660, now + 0.11);
      } else if (kind === 'timer') {
        osc.frequency.setValueAtTime(1046.5, now);
        osc.frequency.setValueAtTime(1318.5, now + 0.14);
      } else {
        osc.frequency.setValueAtTime(740, now);
      }

      env.gain.setValueAtTime(0.001, now);
      env.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

      osc.connect(env);
      env.connect(this.gainNode);
      osc.start(now);
      osc.stop(now + 0.3);
    } catch {
      // ignore cue errors
    }
  }

  public close() {
    this.interrupt();
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.gainNode = null;
  }
}

/**
 * 16kHz PCM microphone capturer with AudioWorklet and ScriptProcessor fallback
 */
export class MicCapturer {
  private ctx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: AudioNode | null = null;
  private muted = false;

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public async start(
    stream: MediaStream,
    onPcmBase64: (base64: string) => void,
    onLevel: (level: number) => void
  ) {
    this.stop();
    const ctx = new AudioContext({ sampleRate: 16000 });
    this.ctx = ctx;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    this.sourceNode = source;
    const sampleRate = ctx.sampleRate;

    const handleSamples = (input: Float32Array) => {
      if (this.muted) {
        onLevel(0);
        return;
      }
      onLevel(computeRmsLevel(input));
      const resampled = downsampleFloat32(input, sampleRate, 16000);
      const base64 = float32ToPcm16Base64(resampled);
      onPcmBase64(base64);
    };

    if (ctx.audioWorklet) {
      try {
        const workletCode = `
          class AstraMicProcessor extends AudioWorkletProcessor {
            constructor() {
              super();
              this._buffer = new Float32Array(2048);
              this._offset = 0;
            }
            process(inputs) {
              const channel = inputs[0] && inputs[0][0];
              if (!channel) return true;
              for (let i = 0; i < channel.length; i++) {
                this._buffer[this._offset++] = channel[i];
                if (this._offset >= this._buffer.length) {
                  this.port.postMessage(this._buffer.slice(0));
                  this._offset = 0;
                }
              }
              return true;
            }
          }
          registerProcessor('astra-mic-processor', AstraMicProcessor);
        `;
        const blobUrl = URL.createObjectURL(new Blob([workletCode], { type: 'application/javascript' }));
        try {
          await ctx.audioWorklet.addModule(blobUrl);
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
        const workletNode = new AudioWorkletNode(ctx, 'astra-mic-processor');
        workletNode.port.onmessage = (ev) => {
          if (ev.data instanceof Float32Array) {
            handleSamples(ev.data);
          }
        };
        source.connect(workletNode);
        this.processorNode = workletNode;
        return;
      } catch {
        // Fall back to ScriptProcessor below
      }
    }

    const scriptNode = ctx.createScriptProcessor(2048, 1, 1);
    scriptNode.onaudioprocess = (ev) => {
      const channel = ev.inputBuffer.getChannelData(0);
      handleSamples(new Float32Array(channel));
    };
    source.connect(scriptNode);
    scriptNode.connect(ctx.destination);
    this.processorNode = scriptNode;
  }

  public stop() {
    try {
      this.processorNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    this.processorNode = null;
    this.sourceNode = null;
    this.ctx = null;
  }
}
