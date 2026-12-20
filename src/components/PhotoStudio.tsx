import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Sparkles,
  Trash2,
  Upload,
  Video,
  VideoOff,
  Wand2,
  ZoomIn,
  Move,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import {
  CharacterConfig,
  DEFAULT_CROP,
  EXPRESSION_SLOTS,
  ExpressionKey,
} from '../types/character';
import { generateDemoPhotos } from '../utils/demoAvatar';

interface PhotoStudioProps {
  config: CharacterConfig;
  onChange: (next: CharacterConfig) => void;
  onLaunchCharacter: () => void;
}

export const PhotoStudio: React.FC<PhotoStudioProps> = ({
  config,
  onChange,
  onLaunchCharacter,
}) => {
  const [activeSlot, setActiveSlot] = useState<ExpressionKey>('neutral');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const [guidedMode, setGuidedMode] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const multiFileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 720 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not access camera. You can upload photos or use the Demo Character instead!';
      setCameraError(msg);
      setCameraActive(false);
    }
  };

  const captureFromVideo = useCallback(
    (slotKey: ExpressionKey) => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;

      const size = Math.min(video.videoWidth, video.videoHeight) || 512;
      const sx = (video.videoWidth - size) / 2;
      const sy = (video.videoHeight - size) / 2;

      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d')!;

      // Mirror horizontally for natural selfie feel
      ctx.translate(512, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, sx, sy, size, size, 0, 0, 512, 512);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

      setFlash(true);
      setTimeout(() => setFlash(false), 180);

      const nextPhotos = {
        ...config.photos,
        [slotKey]: {
          ...config.photos[slotKey],
          imageDataUrl: dataUrl,
          crop: { ...DEFAULT_CROP },
        },
      };
      onChange({ ...config, photos: nextPhotos });

      // Advance to next empty slot
      const currentIdx = EXPRESSION_SLOTS.findIndex((s) => s.key === slotKey);
      const nextSlot = EXPRESSION_SLOTS.find(
        (s, i) => i > currentIdx && !nextPhotos[s.key].imageDataUrl
      );
      if (nextSlot) {
        setActiveSlot(nextSlot.key);
      } else {
        setGuidedMode(false);
      }
    },
    [config, onChange]
  );

  // Countdown timer effect for Snap / Guided Capture
  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      captureFromVideo(activeSlot);
      setCountdown(null);
      return;
    }
    const timer = setTimeout(() => setCountdown((c) => (c !== null ? c - 1 : null)), 800);
    return () => clearTimeout(timer);
  }, [countdown, activeSlot, captureFromVideo]);

  const handleSingleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    readFileAsSquareDataUrl(file, (dataUrl) => {
      onChange({
        ...config,
        photos: {
          ...config.photos,
          [activeSlot]: {
            ...config.photos[activeSlot],
            imageDataUrl: dataUrl,
            crop: { ...DEFAULT_CROP },
          },
        },
      });
    });
    e.target.value = '';
  };

  const handleMultiFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 4);
    if (files.length === 0) return;

    const updated = { ...config.photos };
    let completed = 0;
    files.forEach((file, idx) => {
      const slotKey = EXPRESSION_SLOTS[idx].key;
      readFileAsSquareDataUrl(file, (dataUrl) => {
        updated[slotKey] = {
          ...updated[slotKey],
          imageDataUrl: dataUrl,
          crop: { ...DEFAULT_CROP },
        };
        completed++;
        if (completed === files.length) {
          onChange({ ...config, photos: updated });
        }
      });
    });
    e.target.value = '';
  };

  const handleLoadDemo = () => {
    const demo = generateDemoPhotos();
    const updated = { ...config.photos };
    for (const slot of EXPRESSION_SLOTS) {
      updated[slot.key] = {
        ...updated[slot.key],
        imageDataUrl: demo[slot.key],
        crop: { x: 0, y: 0.02, scale: 1.05 },
      };
    }
    onChange({
      ...config,
      name: config.name === 'Mini Me' ? 'Sunny You' : config.name,
      photos: updated,
    });
  };

  const clearSlot = (key: ExpressionKey) => {
    onChange({
      ...config,
      photos: {
        ...config.photos,
        [key]: {
          ...config.photos[key],
          imageDataUrl: null,
          crop: { ...DEFAULT_CROP },
        },
      },
    });
  };

  const updateCrop = (field: 'x' | 'y' | 'scale', value: number) => {
    onChange({
      ...config,
      photos: {
        ...config.photos,
        [activeSlot]: {
          ...config.photos[activeSlot],
          crop: {
            ...config.photos[activeSlot].crop,
            [field]: value,
          },
        },
      },
    });
  };

  const filledCount = EXPRESSION_SLOTS.filter(
    (s) => Boolean(config.photos[s.key].imageDataUrl)
  ).length;
  const activeMeta = EXPRESSION_SLOTS.find((s) => s.key === activeSlot)!;
  const activePhoto = config.photos[activeSlot];

  return (
    <div style={styles.container}>
      {/* Top Banner */}
      <div style={styles.heroRow}>
        <div>
          <div style={styles.badge}>
            <Sparkles size={14} /> Step 1 · Multi-Photo Character Studio
          </div>
          <h1 style={styles.title}>Snap Your Expressions</h1>
          <p style={styles.subtitle}>
            Click or upload 1 to 4 photos of yourself. More expressions = richer lip-sync and
            Talking-Tom reactions!
          </p>
        </div>

        <div style={styles.heroActions}>
          <button type="button" onClick={handleLoadDemo} style={styles.demoBtn}>
            <Wand2 size={16} /> Try Demo Character
          </button>
          <button
            type="button"
            disabled={filledCount === 0}
            onClick={() => {
              stopCamera();
              onLaunchCharacter();
            }}
            style={{
              ...styles.launchBtn,
              opacity: filledCount === 0 ? 0.45 : 1,
              cursor: filledCount === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            Render My Character ({filledCount}/4)
            <ArrowRight size={18} />
          </button>
        </div>
      </div>

      {/* Main Studio Grid */}
      <div style={styles.grid}>
        {/* Left: Camera / Preview / Framing */}
        <div style={styles.leftPanel}>
          <div style={styles.slotHeader}>
            <span style={{ fontSize: 22 }}>{activeMeta.emoji}</span>
            <div>
              <div style={styles.slotTitle}>
                {activeMeta.label}: <span style={{ color: '#c4b5fd' }}>{activeMeta.prompt}</span>
              </div>
              <div style={styles.slotHint}>{activeMeta.hint}</div>
            </div>
          </div>

          <div style={styles.viewportWrap}>
            {cameraActive ? (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  style={{
                    ...styles.video,
                    transform: 'scaleX(-1)',
                  }}
                />
                {/* Face Alignment Oval Guide */}
                <div style={styles.ovalGuide}>
                  <div style={styles.ovalRing} />
                  <span style={styles.ovalLabel}>Align face inside oval</span>
                </div>
                {countdown !== null && countdown > 0 && (
                  <div style={styles.countdownOverlay}>{countdown}</div>
                )}
              </>
            ) : activePhoto.imageDataUrl ? (
              <div style={styles.previewCropBox}>
                <img
                  src={activePhoto.imageDataUrl}
                  alt={activeMeta.label}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: `translate(${activePhoto.crop.x * 100}%, ${
                      activePhoto.crop.y * 100
                    }%) scale(${activePhoto.crop.scale})`,
                    transition: 'transform 0.08s ease-out',
                  }}
                />
                <div style={styles.headMaskOverlay} />
              </div>
            ) : (
              <div style={styles.emptyViewport}>
                <Camera size={44} style={{ opacity: 0.45, marginBottom: 12 }} />
                <div style={{ fontWeight: 600, fontSize: 16 }}>
                  No photo for "{activeMeta.label}" yet
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                  Start your webcam or upload a selfie below
                </div>
              </div>
            )}

            {flash && <div style={styles.flashOverlay} />}
          </div>

          {cameraError && <div style={styles.errorBox}>{cameraError}</div>}

          {/* Camera & Upload Controls */}
          <div style={styles.controlsRow}>
            {!cameraActive ? (
              <button type="button" onClick={startCamera} style={styles.primaryBtn}>
                <Video size={17} /> Start Camera
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => captureFromVideo(activeSlot)}
                  style={styles.snapBtn}
                >
                  <Camera size={18} /> Snap {activeMeta.label}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGuidedMode(true);
                    setCountdown(3);
                  }}
                  style={styles.secondaryBtn}
                  disabled={countdown !== null}
                >
                  {guidedMode ? 'Snapping...' : '3s Timer Snap'}
                </button>
                <button type="button" onClick={stopCamera} style={styles.ghostBtn}>
                  <VideoOff size={17} />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={styles.secondaryBtn}
            >
              <Upload size={16} /> Upload Photo
            </button>

            <button
              type="button"
              onClick={() => multiFileInputRef.current?.click()}
              style={styles.ghostBtn}
              title="Upload up to 4 photos at once"
            >
              Batch Upload (1-4)
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleSingleFile}
            />
            <input
              ref={multiFileInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={handleMultiFiles}
            />
          </div>

          {/* Face Framing Sliders when viewing an uploaded/captured photo */}
          {!cameraActive && activePhoto.imageDataUrl && (
            <div style={styles.cropPanel}>
              <div style={styles.cropHeader}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                  <Move size={14} /> Adjust Face Framing
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      photos: {
                        ...config.photos,
                        [activeSlot]: {
                          ...activePhoto,
                          crop: { ...DEFAULT_CROP },
                        },
                      },
                    })
                  }
                  style={styles.resetLink}
                >
                  <RotateCcw size={12} /> Reset
                </button>
              </div>
              <div style={styles.sliderGrid}>
                <label style={styles.sliderLabel}>
                  <span>
                    <ZoomIn size={12} /> Zoom
                  </span>
                  <input
                    type="range"
                    min={0.7}
                    max={2.2}
                    step={0.02}
                    value={activePhoto.crop.scale}
                    onChange={(e) => updateCrop('scale', parseFloat(e.target.value))}
                  />
                </label>
                <label style={styles.sliderLabel}>
                  <span>Left / Right</span>
                  <input
                    type="range"
                    min={-0.35}
                    max={0.35}
                    step={0.01}
                    value={activePhoto.crop.x}
                    onChange={(e) => updateCrop('x', parseFloat(e.target.value))}
                  />
                </label>
                <label style={styles.sliderLabel}>
                  <span>Up / Down</span>
                  <input
                    type="range"
                    min={-0.35}
                    max={0.35}
                    step={0.01}
                    value={activePhoto.crop.y}
                    onChange={(e) => updateCrop('y', parseFloat(e.target.value))}
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Right: 4 Expression Slots + Character Name */}
        <div style={styles.rightPanel}>
          <div style={styles.nameCard}>
            <label style={styles.nameLabel}>Character Name</label>
            <input
              type="text"
              value={config.name}
              maxLength={24}
              onChange={(e) => onChange({ ...config, name: e.target.value })}
              placeholder="e.g. Talking Aman"
              style={styles.nameInput}
            />
          </div>

          <div style={styles.slotsList}>
            {EXPRESSION_SLOTS.map((slot) => {
              const photo = config.photos[slot.key];
              const isSelected = activeSlot === slot.key;
              return (
                <div
                  key={slot.key}
                  onClick={() => setActiveSlot(slot.key)}
                  style={{
                    ...styles.slotCard,
                    borderColor: isSelected ? '#a855f7' : 'var(--border-subtle)',
                    background: isSelected
                      ? 'rgba(124, 58, 237, 0.14)'
                      : 'var(--bg-card)',
                  }}
                >
                  <div style={styles.slotThumb}>
                    {photo.imageDataUrl ? (
                      <img
                        src={photo.imageDataUrl}
                        alt={slot.label}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <span style={{ fontSize: 24 }}>{slot.emoji}</span>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>{slot.label}</span>
                      {photo.imageDataUrl && (
                        <span style={styles.donePill}>
                          <Check size={11} /> Ready
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        marginTop: 2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {slot.prompt}
                    </div>
                  </div>

                  {photo.imageDataUrl && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        clearSlot(slot.key);
                      }}
                      style={styles.trashBtn}
                      title="Remove photo"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div style={styles.tipCard}>
            <strong>Pro Tip:</strong> Even 1 photo works! Adding <strong>Mouth Open</strong> and{' '}
            <strong>Big Smile</strong> makes your character switch between your real facial
            expressions as it talks and laughs.
          </div>
        </div>
      </div>
    </div>
  );
};

function readFileAsSquareDataUrl(file: File, onDone: (dataUrl: string) => void) {
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const size = Math.min(img.width, img.height);
      const sx = (img.width - size) / 2;
      const sy = (img.height - size) / 2;
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, sx, sy, size, size, 0, 0, 512, 512);
      onDone(canvas.toDataURL('image/jpeg', 0.92));
    };
    img.src = reader.result as string;
  };
  reader.readAsDataURL(file);
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    maxWidth: 1120,
    margin: '0 auto',
    padding: '24px 20px 48px',
  },
  heroRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 16,
    marginBottom: 24,
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '5px 12px',
    borderRadius: 999,
    background: 'rgba(124, 58, 237, 0.18)',
    border: '1px solid rgba(168, 85, 247, 0.35)',
    color: '#d8b4fe',
    fontSize: 12,
    fontWeight: 600,
    marginBottom: 10,
  },
  title: {
    margin: 0,
    fontSize: 34,
    lineHeight: 1.1,
    letterSpacing: '-0.02em',
  },
  subtitle: {
    margin: '8px 0 0',
    color: 'var(--text-secondary)',
    fontSize: 15,
    maxWidth: 560,
  },
  heroActions: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  demoBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '11px 16px',
    borderRadius: 12,
    border: '1px solid var(--border-subtle)',
    background: 'var(--bg-card)',
    color: '#fde68a',
    fontWeight: 600,
    fontSize: 14,
  },
  launchBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '12px 20px',
    borderRadius: 12,
    border: 'none',
    background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
    color: '#fff',
    fontWeight: 700,
    fontSize: 15,
    boxShadow: '0 8px 24px rgba(124, 58, 237, 0.35)',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))',
    gap: 22,
    alignItems: 'start',
  },
  leftPanel: {
    background: 'var(--bg-panel)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 20,
    padding: 18,
  },
  slotHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  slotTitle: {
    fontWeight: 700,
    fontSize: 16,
  },
  slotHint: {
    fontSize: 12.5,
    color: 'var(--text-secondary)',
  },
  viewportWrap: {
    position: 'relative',
    width: '100%',
    aspectRatio: '1 / 1',
    maxHeight: 400,
    borderRadius: 16,
    overflow: 'hidden',
    background: '#090b12',
    border: '1px solid var(--border-subtle)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  video: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  ovalGuide: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  ovalRing: {
    width: '56%',
    height: '72%',
    borderRadius: '50%',
    border: '2.5px dashed rgba(255, 255, 255, 0.72)',
    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.32)',
  },
  ovalLabel: {
    position: 'absolute',
    bottom: 12,
    fontSize: 12,
    fontWeight: 600,
    background: 'rgba(0,0,0,0.6)',
    padding: '4px 10px',
    borderRadius: 999,
    color: '#fff',
  },
  countdownOverlay: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 92,
    fontWeight: 800,
    color: '#fff',
    background: 'rgba(0, 0, 0, 0.4)',
    textShadow: '0 4px 24px rgba(0,0,0,0.6)',
  },
  previewCropBox: {
    position: 'relative',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  headMaskOverlay: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    background:
      'radial-gradient(ellipse 35% 43% at 50% 48%, transparent 98%, rgba(9, 11, 18, 0.62) 100%)',
  },
  emptyViewport: {
    textAlign: 'center',
    padding: 24,
    color: 'var(--text-primary)',
  },
  flashOverlay: {
    position: 'absolute',
    inset: 0,
    background: '#ffffff',
    opacity: 0.85,
    pointerEvents: 'none',
  },
  errorBox: {
    marginTop: 10,
    padding: '10px 12px',
    borderRadius: 10,
    background: 'rgba(239, 68, 68, 0.14)',
    border: '1px solid rgba(239, 68, 68, 0.35)',
    color: '#fca5a5',
    fontSize: 13,
  },
  controlsRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  primaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    padding: '10px 16px',
    borderRadius: 11,
    border: 'none',
    background: '#7c3aed',
    color: '#fff',
    fontWeight: 600,
    fontSize: 14,
  },
  snapBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    padding: '10px 18px',
    borderRadius: 11,
    border: 'none',
    background: 'linear-gradient(135deg, #10b981, #059669)',
    color: '#fff',
    fontWeight: 700,
    fontSize: 14,
  },
  secondaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    padding: '10px 14px',
    borderRadius: 11,
    border: '1px solid var(--border-subtle)',
    background: 'var(--bg-card)',
    color: '#fff',
    fontWeight: 600,
    fontSize: 13.5,
  },
  ghostBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '10px 12px',
    borderRadius: 11,
    border: '1px solid var(--border-subtle)',
    background: 'transparent',
    color: 'var(--text-secondary)',
    fontWeight: 600,
    fontSize: 13,
  },
  cropPanel: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    background: 'var(--bg-card)',
    border: '1px solid var(--border-subtle)',
  },
  cropHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: 13,
    marginBottom: 10,
  },
  resetLink: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    background: 'none',
    border: 'none',
    color: '#c4b5fd',
    fontSize: 12,
    fontWeight: 600,
  },
  sliderGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 10,
  },
  sliderLabel: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    fontSize: 11.5,
    color: 'var(--text-secondary)',
  },
  rightPanel: {
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
  },
  nameCard: {
    background: 'var(--bg-panel)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 16,
    padding: 16,
  },
  nameLabel: {
    display: 'block',
    fontSize: 12,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: 'var(--text-secondary)',
    marginBottom: 8,
  },
  nameInput: {
    width: '100%',
    padding: '10px 14px',
    borderRadius: 10,
    border: '1px solid var(--border-subtle)',
    background: 'var(--bg-card)',
    color: '#fff',
    fontSize: 15,
    fontWeight: 600,
    outline: 'none',
  },
  slotsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  slotCard: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    border: '1.5px solid var(--border-subtle)',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  slotThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
    background: 'rgba(255,255,255,0.05)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  donePill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    padding: '2px 7px',
    borderRadius: 999,
    background: 'rgba(16, 185, 129, 0.18)',
    color: '#34d399',
    fontSize: 11,
    fontWeight: 700,
  },
  trashBtn: {
    padding: 8,
    borderRadius: 8,
    border: 'none',
    background: 'rgba(239, 68, 68, 0.12)',
    color: '#f87171',
  },
  tipCard: {
    padding: 14,
    borderRadius: 14,
    background: 'rgba(245, 158, 11, 0.1)',
    border: '1px solid rgba(245, 158, 11, 0.28)',
    color: '#fde68a',
    fontSize: 13,
    lineHeight: 1.5,
  },
};
