import { VoicePreset } from '../types/character';
import { PokeZone } from '../components/CharacterCanvas';

export interface VoiceEngineCallbacks {
  onListeningStart: () => void;
  onListeningStop: () => void;
  onSpeakingStart: () => void;
  onSpeakingEnd: () => void;
  onAudioLevel: (level: number) => void;
  onError: (msg: string) => void;
}

export class VoiceEngine {
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private isRecording = false;
  private isPlaying = false;
  private autoListen = false;
  private vadTimer: number | null = null;
  private levelRaf: number | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  private ensureContext(): AudioContext {
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  /** Returns an audio MediaStreamDestination for mixing into video recordings */
  public getRecordingAudioStream(): MediaStream {
    const ctx = this.ensureContext();
    if (!this.streamDest) {
      this.streamDest = ctx.createMediaStreamDestination();
    }
    return this.streamDest.stream;
  }

  public async startPushToTalk(callbacks: VoiceEngineCallbacks) {
    this.stopSpeaking();
    this.autoListen = false;
    await this.beginMicCapture(callbacks, false);
  }

  public stopPushToTalk() {
    if (this.recorder && this.recorder.state === 'recording') {
      this.recorder.stop();
    }
  }

  public async startAutoListen(
    getPreset: () => { preset: VoicePreset; semitones: number },
    callbacks: VoiceEngineCallbacks
  ) {
    this.autoListen = true;
    await this.beginMicCapture(callbacks, true, getPreset);
  }

  public stopAll(callbacks?: Partial<VoiceEngineCallbacks>) {
    this.autoListen = false;
    if (this.vadTimer) {
      clearInterval(this.vadTimer);
      this.vadTimer = null;
    }
    if (this.levelRaf) {
      cancelAnimationFrame(this.levelRaf);
      this.levelRaf = null;
    }
    if (this.recorder && this.recorder.state === 'recording') {
      this.recorder.stop();
    }
    this.isRecording = false;
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    this.stopSpeaking();
    callbacks?.onAudioLevel?.(0);
    callbacks?.onListeningStop?.();
  }

  public stopSpeaking() {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
      } catch {
        // ignore
      }
      this.activeSource = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isPlaying = false;
  }

  private async beginMicCapture(
    callbacks: VoiceEngineCallbacks,
    vadMode: boolean,
    getPreset?: () => { preset: VoicePreset; semitones: number }
  ) {
    try {
      const ctx = this.ensureContext();
      if (!this.mediaStream) {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      }

      const source = ctx.createMediaStreamSource(this.mediaStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      if (!vadMode) {
        // Simple Push-To-Talk
        this.startRecorder(callbacks, () => {});
        callbacks.onListeningStart();

        const monitorLevel = () => {
          if (!this.isRecording) return;
          analyser.getByteTimeDomainData(dataArray);
          const rms = computeRms(dataArray);
          callbacks.onAudioLevel(Math.min(1, rms * 3.2));
          this.levelRaf = requestAnimationFrame(monitorLevel);
        };
        this.levelRaf = requestAnimationFrame(monitorLevel);
      } else {
        // Talking Tom Auto-Listen (VAD)
        callbacks.onListeningStart();
        let speechActive = false;
        let lastSoundTime = 0;
        let speechStartTime = 0;

        this.vadTimer = window.setInterval(() => {
          if (!this.autoListen || this.isPlaying) return;

          analyser.getByteTimeDomainData(dataArray);
          const rms = computeRms(dataArray);
          callbacks.onAudioLevel(Math.min(1, rms * 3.2));

          const now = performance.now();
          if (rms > 0.045) {
            lastSoundTime = now;
            if (!speechActive) {
              speechActive = true;
              speechStartTime = now;
              this.startRecorder(callbacks, async (blob) => {
                if (now - speechStartTime > 250 && this.autoListen) {
                  const cfg = getPreset ? getPreset() : { preset: 'tom' as VoicePreset, semitones: 5 };
                  await this.playBlobPitchShifted(blob, cfg.preset, cfg.semitones, callbacks);
                  if (this.autoListen) {
                    callbacks.onListeningStart();
                  }
                }
              });
            }
          } else if (speechActive && now - lastSoundTime > 850) {
            speechActive = false;
            if (this.recorder && this.recorder.state === 'recording') {
              this.recorder.stop();
            }
          }
        }, 60);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone access denied. You can still type text for your character to speak!';
      callbacks.onError(msg);
      this.stopAll(callbacks);
    }
  }

  private startRecorder(
    callbacks: VoiceEngineCallbacks,
    onBlobReady: (blob: Blob) => void
  ) {
    if (!this.mediaStream) return;
    this.chunks = [];
    const mimeType = MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : '';
    const recorder = mimeType
      ? new MediaRecorder(this.mediaStream, { mimeType })
      : new MediaRecorder(this.mediaStream);

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    recorder.onstop = () => {
      this.isRecording = false;
      if (this.levelRaf) {
        cancelAnimationFrame(this.levelRaf);
        this.levelRaf = null;
      }
      callbacks.onAudioLevel(0);
      if (this.chunks.length > 0) {
        const blob = new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' });
        onBlobReady(blob);
      }
    };

    this.recorder = recorder;
    this.isRecording = true;
    recorder.start(100);
  }

  /**
   * Stops push-to-talk and immediately plays back with pitch shift
   */
  public finishPushToTalkAndRepeat(
    preset: VoicePreset,
    semitones: number,
    callbacks: VoiceEngineCallbacks
  ) {
    if (!this.recorder || this.recorder.state !== 'recording') return;
    const prevOnStop = this.recorder.onstop;
    this.recorder.onstop = (ev) => {
      if (prevOnStop) prevOnStop.call(this.recorder!, ev);
      if (this.chunks.length > 0) {
        const blob = new Blob(this.chunks, {
          type: this.recorder?.mimeType || 'audio/webm',
        });
        callbacks.onListeningStop();
        this.playBlobPitchShifted(blob, preset, semitones, callbacks);
      }
    };
    this.recorder.stop();
  }

  public async playBlobPitchShifted(
    blob: Blob,
    preset: VoicePreset,
    semitones: number,
    callbacks: VoiceEngineCallbacks
  ) {
    try {
      const ctx = this.ensureContext();
      const arrayBuf = await blob.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(arrayBuf);

      // Ignore tiny accidental clicks
      if (audioBuf.duration < 0.2) return;

      this.stopSpeaking();
      this.isPlaying = true;
      callbacks.onSpeakingStart();

      const source = ctx.createBufferSource();
      source.buffer = audioBuf;
      source.playbackRate.value = Math.pow(2, semitones / 12);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      let lastNode: AudioNode = source;

      // Optional Robot ring modulation
      let osc: OscillatorNode | null = null;
      if (preset === 'robot') {
        const ringGain = ctx.createGain();
        ringGain.gain.value = 0.5;
        osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = 48;
        const oscGain = ctx.createGain();
        oscGain.gain.value = 0.5;
        osc.connect(oscGain);
        oscGain.connect(ringGain.gain);
        lastNode.connect(ringGain);
        lastNode = ringGain;
        osc.start();
      }

      lastNode.connect(analyser);
      analyser.connect(ctx.destination);
      if (this.streamDest) {
        analyser.connect(this.streamDest);
      }

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const pumpLevel = () => {
        if (!this.isPlaying) return;
        analyser.getByteTimeDomainData(dataArray);
        const rms = computeRms(dataArray);
        callbacks.onAudioLevel(Math.min(1, rms * 3.8));
        requestAnimationFrame(pumpLevel);
      };

      source.onended = () => {
        this.isPlaying = false;
        this.activeSource = null;
        if (osc) {
          try {
            osc.stop();
          } catch {
            // ignore
          }
        }
        callbacks.onAudioLevel(0);
        callbacks.onSpeakingEnd();
      };

      this.activeSource = source;
      source.start();
      requestAnimationFrame(pumpLevel);
    } catch (err) {
      this.isPlaying = false;
      callbacks.onAudioLevel(0);
      callbacks.onSpeakingEnd();
      callbacks.onError(
        err instanceof Error ? err.message : 'Failed to process recorded audio.'
      );
    }
  }

  /**
   * Text-to-Speech fallback / "Make Character Say..."
   */
  public speakText(
    text: string,
    preset: VoicePreset,
    semitones: number,
    callbacks: VoiceEngineCallbacks
  ) {
    if (!text.trim()) return;
    if (!('speechSynthesis' in window)) {
      callbacks.onError('Text-to-Speech is not supported in this browser.');
      return;
    }

    this.stopSpeaking();
    const utter = new SpeechSynthesisUtterance(text.trim());

    // Map semitones to Web Speech pitch (0.5 to 2.0)
    const pitch = Math.min(2.0, Math.max(0.5, 1 + semitones * 0.08));
    utter.pitch = preset === 'robot' ? 0.75 : pitch;
    utter.rate = preset === 'chipmunk' ? 1.2 : preset === 'deep' ? 0.9 : 1.05;

    let pulseTimer: number | null = null;
    let phase = 0;

    utter.onstart = () => {
      this.isPlaying = true;
      callbacks.onSpeakingStart();
      pulseTimer = window.setInterval(() => {
        phase += 0.55;
        const level = 0.35 + Math.abs(Math.sin(phase)) * 0.55;
        callbacks.onAudioLevel(level);
      }, 65);
    };

    utter.onboundary = () => {
      callbacks.onAudioLevel(0.92);
    };

    const cleanup = () => {
      this.isPlaying = false;
      if (pulseTimer) clearInterval(pulseTimer);
      callbacks.onAudioLevel(0);
      callbacks.onSpeakingEnd();
    };

    utter.onend = cleanup;
    utter.onerror = cleanup;

    window.speechSynthesis.speak(utter);
  }

  /**
   * Fun synthesized Talking Tom sound effects when poked!
   */
  public playPokeSfx(zone: PokeZone) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    if (zone === 'head') {
      // Cartoon boing
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.32);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (this.streamDest) gain.connect(this.streamDest);
      osc.start(now);
      osc.stop(now + 0.36);
    } else if (zone === 'belly') {
      // Playful giggle chirps
      [0, 0.11, 0.22].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const base = 420 + i * 75;
        osc.frequency.setValueAtTime(base, now + offset);
        osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + offset + 0.08);
        gain.gain.setValueAtTime(0.22, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);
        osc.connect(gain);
        gain.connect(ctx.destination);
        if (this.streamDest) gain.connect(this.streamDest);
        osc.start(now + offset);
        osc.stop(now + offset + 0.11);
      });
    } else {
      // Cheek pop
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (this.streamDest) gain.connect(this.streamDest);
      osc.start(now);
      osc.stop(now + 0.11);
    }
  }
}

function computeRms(data: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = (data[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / data.length);
}
