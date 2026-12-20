import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Circle,
  Download,
  Mic,
  MicOff,
  Palette,
  Radio,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import {
  Accessory,
  CharacterConfig,
  CharacterMood,
  RenderStyle,
  SceneTheme,
  VoicePreset,
} from '../types/character';
import { CharacterCanvas, PokeZone } from './CharacterCanvas';
import { VoiceEngine, VoiceEngineCallbacks } from '../utils/voiceEngine';

interface CharacterStageProps {
  config: CharacterConfig;
  onChange: (next: CharacterConfig) => void;
  onBackToStudio: () => void;
}

const VOICE_PRESETS: Array<{ key: VoicePreset; label: string; semitones: number }> = [
  { key: 'tom', label: 'Talking Tom', semitones: 5 },
  { key: 'chipmunk', label: 'Chipmunk', semitones: 9 },
  { key: 'normal', label: 'Natural', semitones: 0 },
  { key: 'deep', label: 'Deep Bass', semitones: -5 },
  { key: 'robot', label: 'Robot', semitones: -2 },
];

const OUTFIT_COLORS = [
  '#6366f1',
  '#ec4899',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#06b6d4',
  '#8b5cf6',
];

const QUICK_PHRASES = [
  'Hey there! Look, it is really me talking!',
  'Haha! Stop poking my belly, that tickles!',
  'Welcome to TalkingYou! Say something cool!',
];

export const CharacterStage: React.FC<CharacterStageProps> = ({
  config,
  onChange,
  onBackToStudio,
}) => {
  const [mood, setMood] = useState<CharacterMood>('idle');
  const [autoMode, setAutoMode] = useState(false);
  const [holdingTalk, setHoldingTalk] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [clipUrl, setClipUrl] = useState<string | null>(null);

  const audioLevelRef = useRef<number>(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const voiceRef = useRef<VoiceEngine | null>(null);
  const clipRecorderRef = useRef<MediaRecorder | null>(null);
  const clipChunksRef = useRef<Blob[]>([]);
  const pokeTimeoutRef = useRef<number | null>(null);

  const configRef = useRef(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    const engine = new VoiceEngine();
    voiceRef.current = engine;
    return () => {
      engine.stopAll();
      if (pokeTimeoutRef.current) clearTimeout(pokeTimeoutRef.current);
    };
  }, []);

  const callbacks: VoiceEngineCallbacks = {
    onListeningStart: () => {
      setErrorMsg(null);
      setMood('listening');
    },
    onListeningStop: () => {
      setMood((m) => (m === 'listening' ? 'idle' : m));
    },
    onSpeakingStart: () => {
      setMood('talking');
    },
    onSpeakingEnd: () => {
      setMood('idle');
    },
    onAudioLevel: (lvl) => {
      audioLevelRef.current = lvl;
    },
    onError: (msg) => {
      setErrorMsg(msg);
      setAutoMode(false);
      setHoldingTalk(false);
      setMood('idle');
    },
  };

  const toggleAutoListen = async () => {
    const engine = voiceRef.current;
    if (!engine) return;
    if (autoMode) {
      setAutoMode(false);
      engine.stopAll(callbacks);
    } else {
      setAutoMode(true);
      await engine.startAutoListen(
        () => ({
          preset: configRef.current.voicePreset,
          semitones: configRef.current.pitchSemitones,
        }),
        callbacks
      );
    }
  };

  const handleHoldStart = async () => {
    if (autoMode) {
      setAutoMode(false);
      voiceRef.current?.stopAll(callbacks);
    }
    setHoldingTalk(true);
    await voiceRef.current?.startPushToTalk(callbacks);
  };

  const handleHoldEnd = () => {
    if (!holdingTalk) return;
    setHoldingTalk(false);
    voiceRef.current?.finishPushToTalkAndRepeat(
      config.voicePreset,
      config.pitchSemitones,
      callbacks
    );
  };

  const handleSpeakText = (phrase?: string) => {
    const text = phrase ?? textInput;
    if (!text.trim()) return;
    if (autoMode) {
      setAutoMode(false);
      voiceRef.current?.stopAll(callbacks);
    }
    voiceRef.current?.speakText(
      text,
      config.voicePreset,
      config.pitchSemitones,
      callbacks
    );
    if (!phrase) setTextInput('');
  };

  const handlePoke = (zone: PokeZone) => {
    if (mood === 'talking' || mood === 'listening') return;
    if (pokeTimeoutRef.current) clearTimeout(pokeTimeoutRef.current);

    voiceRef.current?.playPokeSfx(zone);

    if (zone === 'head') setMood('dizzy');
    else if (zone === 'belly') setMood('giggling');
    else setMood('surprised');

    pokeTimeoutRef.current = window.setTimeout(() => {
      setMood('idle');
    }, 1300);
  };

  const toggleClipRecording = () => {
    if (isRecordingClip) {
      clipRecorderRef.current?.stop();
      setIsRecordingClip(false);
      return;
    }

    const canvas = canvasRef.current;
    const engine = voiceRef.current;
    if (!canvas || !engine) return;

    setClipUrl(null);
    const videoStream = canvas.captureStream(30);
    const audioStream = engine.getRecordingAudioStream();

    const combined = new MediaStream([
      ...videoStream.getVideoTracks(),
      ...audioStream.getAudioTracks(),
    ]);

    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';

    const recorder = new MediaRecorder(combined, { mimeType: mime });
    clipChunksRef.current = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) clipChunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(clipChunksRef.current, { type: mime });
      setClipUrl(URL.createObjectURL(blob));
    };

    clipRecorderRef.current = recorder;
    recorder.start(100);
    setIsRecordingClip(true);
  };

  return (
    <div style={styles.container}>
      {/* Top Bar */}
      <div style={styles.topBar}>
        <button
          type="button"
          onClick={() => {
            voiceRef.current?.stopAll(callbacks);
            onBackToStudio();
          }}
          style={styles.backBtn}
        >
          <ArrowLeft size={16} /> Edit Photos
        </button>

        <div style={styles.statusPill}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background:
                mood === 'listening'
                  ? '#10b981'
                  : mood === 'talking'
                  ? '#a855f7'
                  : '#64748b',
            }}
          />
          {mood === 'listening'
            ? 'Listening to you...'
            : mood === 'talking'
            ? `${config.name || 'Character'} is speaking!`
            : mood === 'giggling'
            ? 'Hehe! That tickles!'
            : mood === 'dizzy'
            ? 'Whoa, dizzy!'
            : mood === 'surprised'
            ? 'Whoa!'
            : 'Tap character or speak into mic'}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={toggleClipRecording}
            style={{
              ...styles.recordBtn,
              background: isRecordingClip
                ? 'rgba(239, 68, 68, 0.22)'
                : 'var(--bg-card)',
              borderColor: isRecordingClip ? '#ef4444' : 'var(--border-subtle)',
              color: isRecordingClip ? '#fca5a5' : '#fff',
            }}
          >
            {isRecordingClip ? <Square size={14} /> : <Circle size={14} fill="#ef4444" color="#ef4444" />}
            {isRecordingClip ? 'Stop Clip' : 'Record Clip'}
          </button>

          {clipUrl && (
            <a
              href={clipUrl}
              download={`${(config.name || 'talkingyou').toLowerCase().replace(/\s+/g, '-')}.webm`}
              style={styles.downloadLink}
            >
              <Download size={14} /> Save Video
            </a>
          )}
        </div>
      </div>

      {/* Main Stage Grid */}
      <div style={styles.grid}>
        {/* Left: Character Canvas + Voice Action Controls */}
        <div style={styles.stageCol}>
          <CharacterCanvas
            config={config}
            mood={mood}
            audioLevelRef={audioLevelRef}
            onPoke={handlePoke}
            canvasRef={canvasRef}
          />

          {errorMsg && <div style={styles.errorBox}>{errorMsg}</div>}

          {/* Talking Tom Voice Controls */}
          <div style={styles.voiceBar}>
            <button
              type="button"
              onClick={toggleAutoListen}
              style={{
                ...styles.autoBtn,
                background: autoMode
                  ? 'linear-gradient(135deg, #10b981, #059669)'
                  : 'var(--bg-card)',
                borderColor: autoMode ? '#34d399' : 'var(--border-subtle)',
              }}
            >
              {autoMode ? <Radio size={18} /> : <MicOff size={18} />}
              {autoMode ? 'Talking Tom Mode: ON' : 'Auto-Repeat Mode'}
            </button>

            <button
              type="button"
              onPointerDown={handleHoldStart}
              onPointerUp={handleHoldEnd}
              onPointerLeave={handleHoldEnd}
              style={{
                ...styles.holdBtn,
                transform: holdingTalk ? 'scale(0.97)' : 'scale(1)',
                background: holdingTalk
                  ? 'linear-gradient(135deg, #ef4444, #f97316)'
                  : 'linear-gradient(135deg, #7c3aed, #ec4899)',
              }}
            >
              <Mic size={19} />
              {holdingTalk ? 'Listening... Release to Repeat!' : 'Hold to Talk'}
            </button>
          </div>

          {/* Type to Speak */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSpeakText();
            }}
            style={styles.ttsForm}
          >
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={`Type anything for ${config.name || 'your character'} to say...`}
              style={styles.ttsInput}
            />
            <button type="submit" style={styles.ttsBtn}>
              <Send size={16} /> Speak
            </button>
          </form>

          <div style={styles.quickChips}>
            {QUICK_PHRASES.map((phrase, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSpeakText(phrase)}
                style={styles.chipBtn}
              >
                <Volume2 size={12} /> "{phrase.slice(0, 28)}..."
              </button>
            ))}
          </div>
        </div>

        {/* Right: Voice & Appearance Customizer */}
        <div style={styles.sidePanel}>
          {/* Voice Changer */}
          <div style={styles.card}>
            <div style={styles.cardTitle}>
              <Mic size={16} color="#a855f7" /> Voice Changer
            </div>
            <div style={styles.presetGrid}>
              {VOICE_PRESETS.map((p) => {
                const active = config.voicePreset === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...config,
                        voicePreset: p.key,
                        pitchSemitones: p.semitones,
                      })
                    }
                    style={{
                      ...styles.pillBtn,
                      borderColor: active ? '#a855f7' : 'var(--border-subtle)',
                      background: active
                        ? 'rgba(124, 58, 237, 0.22)'
                        : 'var(--bg-card)',
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <label style={styles.pitchSlider}>
              <span>
                Pitch Shift: <strong>{config.pitchSemitones > 0 ? `+${config.pitchSemitones}` : config.pitchSemitones}</strong> semitones
              </span>
              <input
                type="range"
                min={-8}
                max={12}
                step={1}
                value={config.pitchSemitones}
                onChange={(e) =>
                  onChange({ ...config, pitchSemitones: parseInt(e.target.value, 10) })
                }
              />
            </label>
          </div>

          {/* Render Style */}
          <div style={styles.card}>
            <div style={styles.cardTitle}>
              <Sparkles size={16} color="#f59e0b" /> Character Style
            </div>
            <div style={styles.presetGrid}>
              {(
                [
                  ['toon', 'Toon'],
                  ['classic', 'Photo'],
                  ['comic', 'Comic'],
                  ['neon', 'Neon'],
                ] as Array<[RenderStyle, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChange({ ...config, style: key })}
                  style={{
                    ...styles.pillBtn,
                    borderColor:
                      config.style === key ? '#f59e0b' : 'var(--border-subtle)',
                    background:
                      config.style === key
                        ? 'rgba(245, 158, 11, 0.16)'
                        : 'var(--bg-card)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Scene & Accessories */}
          <div style={styles.card}>
            <div style={styles.cardTitle}>
              <Palette size={16} color="#38bdf8" /> Scene, Outfit & Props
            </div>

            <div style={styles.subLabel}>Background</div>
            <div style={styles.presetGrid}>
              {(
                [
                  ['livingroom', 'Living Room'],
                  ['stage', 'Neon Stage'],
                  ['space', 'Outer Space'],
                  ['park', 'Sunny Park'],
                ] as Array<[SceneTheme, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChange({ ...config, scene: key })}
                  style={{
                    ...styles.pillBtn,
                    borderColor:
                      config.scene === key ? '#38bdf8' : 'var(--border-subtle)',
                    background:
                      config.scene === key
                        ? 'rgba(56, 189, 248, 0.16)'
                        : 'var(--bg-card)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={styles.subLabel}>Hoodie Color</div>
            <div style={styles.colorRow}>
              {OUTFIT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onChange({ ...config, outfitColor: hex })}
                  style={{
                    ...styles.colorDot,
                    background: hex,
                    outline:
                      config.outfitColor === hex ? '3px solid #fff' : 'none',
                    outlineOffset: 2,
                  }}
                />
              ))}
            </div>

            <div style={styles.subLabel}>Accessory</div>
            <div style={styles.presetGrid}>
              {(
                [
                  ['none', 'None'],
                  ['sunglasses', 'Shades'],
                  ['crown', 'Crown'],
                  ['headphones', 'Headphones'],
                  ['partyhat', 'Party Hat'],
                ] as Array<[Accessory, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChange({ ...config, accessory: key })}
                  style={{
                    ...styles.pillBtn,
                    borderColor:
                      config.accessory === key ? '#ec4899' : 'var(--border-subtle)',
                    background:
                      config.accessory === key
                        ? 'rgba(236, 72, 153, 0.16)'
                        : 'var(--bg-card)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  container: {
    maxWidth: 1120,
    margin: '0 auto',
    padding: '20px 20px 48px',
  },
  topBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 20,
  },
  backBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    padding: '9px 14px',
    borderRadius: 11,
    border: '1px solid var(--border-subtle)',
    background: 'var(--bg-panel)',
    color: '#fff',
    fontWeight: 600,
    fontSize: 13.5,
  },
  statusPill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '7px 14px',
    borderRadius: 999,
    background: 'var(--bg-panel)',
    border: '1px solid var(--border-subtle)',
    fontSize: 13,
    fontWeight: 600,
    color: '#e2e8f0',
  },
  recordBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    padding: '9px 14px',
    borderRadius: 11,
    border: '1px solid var(--border-subtle)',
    fontWeight: 600,
    fontSize: 13,
  },
  downloadLink: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '9px 14px',
    borderRadius: 11,
    background: '#10b981',
    color: '#fff',
    textDecoration: 'none',
    fontWeight: 700,
    fontSize: 13,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))',
    gap: 24,
    alignItems: 'start',
  },
  stageCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
  },
  errorBox: {
    padding: '10px 14px',
    borderRadius: 12,
    background: 'rgba(239, 68, 68, 0.14)',
    border: '1px solid rgba(239, 68, 68, 0.35)',
    color: '#fca5a5',
    fontSize: 13,
  },
  voiceBar: {
    display: 'grid',
    gridTemplateColumns: '1fr 1.25fr',
    gap: 10,
  },
  autoBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: '13px 14px',
    borderRadius: 14,
    border: '1.5px solid var(--border-subtle)',
    color: '#fff',
    fontWeight: 700,
    fontSize: 13.5,
  },
  holdBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: '13px 16px',
    borderRadius: 14,
    border: 'none',
    color: '#fff',
    fontWeight: 700,
    fontSize: 14.5,
    boxShadow: '0 8px 24px rgba(124, 58, 237, 0.35)',
    userSelect: 'none',
  },
  ttsForm: {
    display: 'flex',
    gap: 8,
  },
  ttsInput: {
    flex: 1,
    padding: '11px 14px',
    borderRadius: 12,
    border: '1px solid var(--border-subtle)',
    background: 'var(--bg-panel)',
    color: '#fff',
    fontSize: 14,
    outline: 'none',
  },
  ttsBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '11px 16px',
    borderRadius: 12,
    border: 'none',
    background: '#3b82f6',
    color: '#fff',
    fontWeight: 700,
    fontSize: 14,
  },
  quickChips: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 7,
  },
  chipBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    padding: '6px 10px',
    borderRadius: 999,
    border: '1px solid var(--border-subtle)',
    background: 'var(--bg-panel)',
    color: 'var(--text-secondary)',
    fontSize: 12,
  },
  sidePanel: {
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  },
  card: {
    background: 'var(--bg-panel)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 18,
    padding: 16,
  },
  cardTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    fontWeight: 700,
    fontSize: 15,
    marginBottom: 12,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--text-secondary)',
    marginTop: 12,
    marginBottom: 8,
  },
  presetGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
  },
  pillBtn: {
    padding: '7px 12px',
    borderRadius: 10,
    border: '1.5px solid var(--border-subtle)',
    color: '#fff',
    fontSize: 13,
    fontWeight: 600,
  },
  pitchSlider: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    marginTop: 14,
    fontSize: 13,
    color: 'var(--text-secondary)',
  },
  colorRow: {
    display: 'flex',
    gap: 10,
    flexWrap: 'wrap',
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: '50%',
    border: 'none',
  },
};
