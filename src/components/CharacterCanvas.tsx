import React, { useEffect, useRef } from 'react';
import {
  Accessory,
  CharacterConfig,
  CharacterMood,
  ExpressionKey,
  FaceCrop,
  RenderStyle,
  SceneTheme,
} from '../types/character';

export type PokeZone = 'head' | 'belly' | 'cheek';

interface CharacterCanvasProps {
  config: CharacterConfig;
  mood: CharacterMood;
  /** Real-time audio amplitude 0..1 */
  audioLevelRef: React.MutableRefObject<number>;
  onPoke: (zone: PokeZone) => void;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
}

const CANVAS_W = 640;
const CANVAS_H = 680;

export const CharacterCanvas: React.FC<CharacterCanvasProps> = ({
  config,
  mood,
  audioLevelRef,
  onPoke,
  canvasRef: externalCanvasRef,
}) => {
  const internalRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = externalCanvasRef ?? internalRef;

  const imagesRef = useRef<Partial<Record<ExpressionKey, HTMLImageElement>>>({});
  const moodRef = useRef<CharacterMood>(mood);
  const configRef = useRef<CharacterConfig>(config);
  const pokeTimeRef = useRef<number>(0);

  useEffect(() => {
    moodRef.current = mood;
    if (mood === 'dizzy' || mood === 'giggling' || mood === 'surprised') {
      pokeTimeRef.current = performance.now();
    }
  }, [mood]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  // Preload expression images whenever photos change
  useEffect(() => {
    const keys: ExpressionKey[] = ['neutral', 'talking', 'happy', 'surprised'];
    for (const k of keys) {
      const url = config.photos[k].imageDataUrl;
      if (url) {
        const img = new Image();
        img.src = url;
        imagesRef.current[k] = img;
      } else {
        delete imagesRef.current[k];
      }
    }
  }, [config.photos]);

  useEffect(() => {
    let rafId = 0;
    let smoothedAudio = 0;
    let nextBlinkAt = performance.now() + 2600;
    let blinkProgress = 0; // 0 = open, 1 = closed

    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(render);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cfg = configRef.current;
      const currentMood = moodRef.current;
      const rawAudio = audioLevelRef.current;
      smoothedAudio = smoothedAudio * 0.65 + rawAudio * 0.35;

      const t = now * 0.001; // seconds

      // Blink timing
      if (now >= nextBlinkAt && blinkProgress === 0) {
        blinkProgress = 0.01;
      }
      if (blinkProgress > 0) {
        blinkProgress += 0.14;
        if (blinkProgress >= 2) {
          blinkProgress = 0;
          nextBlinkAt = now + 2200 + Math.random() * 2800;
        }
      }
      const blinkAmount = blinkProgress <= 1 ? blinkProgress : 2 - blinkProgress;

      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      // 1. Scene Background
      drawScene(ctx, cfg.scene, t, currentMood, smoothedAudio);

      // 2. Compute character animation transforms
      const breathe = Math.sin(t * 2.4) * 4;
      let bodyY = 0;
      let bodyScaleX = 1;
      let bodyScaleY = 1;
      let headTilt = Math.sin(t * 1.4) * 0.025;
      let headOffsetX = 0;
      let headOffsetY = 0;

      if (currentMood === 'talking') {
        const bounce = smoothedAudio * 14;
        bodyY = -bounce * 0.5;
        headOffsetY = -bounce * 0.8 + Math.sin(t * 14) * smoothedAudio * 3;
        headTilt = Math.sin(t * 7) * (0.04 + smoothedAudio * 0.08);
        bodyScaleY = 1 + smoothedAudio * 0.045;
        bodyScaleX = 1 - smoothedAudio * 0.02;
      } else if (currentMood === 'listening') {
        headTilt = -0.11 + Math.sin(t * 3) * 0.02;
        bodyScaleY = 1.02;
        headOffsetY = 4;
      } else if (currentMood === 'giggling') {
        const laugh = Math.abs(Math.sin(t * 16));
        bodyY = -laugh * 16;
        headOffsetY = -laugh * 6;
        headTilt = Math.sin(t * 12) * 0.09;
      } else if (currentMood === 'dizzy') {
        headOffsetX = Math.sin(t * 10) * 10;
        headOffsetY = Math.cos(t * 10) * 6;
        headTilt = Math.sin(t * 8) * 0.16;
      } else if (currentMood === 'surprised') {
        const elapsed = Math.min(1, (now - pokeTimeRef.current) / 350);
        const pop = Math.sin(elapsed * Math.PI);
        bodyY = -pop * 26;
        bodyScaleY = 1 + pop * 0.08;
        bodyScaleX = 1 - pop * 0.04;
      }

      const centerX = CANVAS_W / 2;
      const groundY = CANVAS_H - 68;

      // Ground Shadow
      ctx.save();
      const shadowScale = Math.max(0.7, 1 + bodyY / 120);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(centerX, groundY + 14, 118 * shadowScale, 22 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 3. Draw Stylized Body
      ctx.save();
      ctx.translate(centerX, groundY + bodyY);
      ctx.scale(bodyScaleX, bodyScaleY);
      drawCharacterBody(ctx, cfg.outfitColor, currentMood, t, smoothedAudio, breathe);
      ctx.restore();

      // 4. Draw Multi-Photo Animated Head
      const headCenterX = centerX + headOffsetX;
      const headCenterY = 260 + breathe * 0.6 + bodyY + headOffsetY;

      ctx.save();
      ctx.translate(headCenterX, headCenterY);
      ctx.rotate(headTilt);

      // Talking jaw/face squash-and-stretch
      if (currentMood === 'talking') {
        const jawStretch = 1 + smoothedAudio * 0.065;
        ctx.scale(1 - smoothedAudio * 0.025, jawStretch);
      }

      drawHeadFromPhotos(
        ctx,
        cfg,
        imagesRef.current,
        currentMood,
        smoothedAudio,
        blinkAmount
      );

      // 5. Accessories
      drawAccessory(ctx, cfg.accessory, t);

      // 6. Mood FX (Dizzy stars, Laugh notes, Listening waves, Exclamation)
      drawMoodEffects(ctx, currentMood, t, smoothedAudio);

      ctx.restore();

      // Subtle character name plate at bottom
      if (cfg.name.trim()) {
        ctx.save();
        ctx.font = '700 18px "Fredoka", "Plus Jakarta Sans", sans-serif';
        const text = cfg.name.trim();
        const w = ctx.measureText(text).width + 34;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        roundRect(ctx, centerX - w / 2, CANVAS_H - 42, w, 30, 15);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, centerX, CANVAS_H - 27);
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [audioLevelRef, canvasRef]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_H;

    // Head region (top) vs Cheek vs Belly
    const dx = x - CANVAS_W / 2;
    const dyHead = y - 260;
    const distHead = Math.hypot(dx, dyHead);

    if (distHead < 155) {
      if (y < 210) {
        onPoke('head');
      } else {
        onPoke('cheek');
      }
    } else if (y >= 390 && y <= 600 && Math.abs(dx) < 130) {
      onPoke('belly');
    } else {
      onPoke('head');
    }
  };

  return (
    <canvas
      ref={canvasRef}
      width={CANVAS_W}
      height={CANVAS_H}
      onPointerDown={handlePointerDown}
      style={{
        width: '100%',
        maxWidth: 480,
        aspectRatio: `${CANVAS_W} / ${CANVAS_H}`,
        borderRadius: 24,
        cursor: 'pointer',
        touchAction: 'manipulation',
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.5)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        display: 'block',
        margin: '0 auto',
      }}
      title="Tap head, cheeks, or belly to interact!"
    />
  );
};

function drawScene(
  ctx: CanvasRenderingContext2D,
  scene: SceneTheme,
  t: number,
  mood: CharacterMood,
  audio: number
) {
  if (scene === 'livingroom') {
    const wallGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H * 0.72);
    wallGrad.addColorStop(0, '#2a2240');
    wallGrad.addColorStop(1, '#3b2f5c');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Soft warm spotlight
    const spot = ctx.createRadialGradient(320, 260, 30, 320, 290, 340);
    spot.addColorStop(0, 'rgba(253, 224, 71, 0.16)');
    spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Framed picture on wall
    ctx.fillStyle = '#1e1b2e';
    roundRect(ctx, 64, 90, 108, 130, 10);
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(118, 145, 22, 0, Math.PI * 2);
    ctx.fill();

    // Window on right
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 468, 82, 114, 150, 12);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(542, 122, 14, 0, Math.PI * 2);
    ctx.fill();

    // Wooden floor
    const floorGrad = ctx.createLinearGradient(0, CANVAS_H * 0.72, 0, CANVAS_H);
    floorGrad.addColorStop(0, '#5c3a21');
    floorGrad.addColorStop(1, '#362010');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, CANVAS_H * 0.72, CANVAS_W, CANVAS_H * 0.28);

    // Baseboard
    ctx.fillStyle = '#251738';
    ctx.fillRect(0, CANVAS_H * 0.72 - 10, CANVAS_W, 14);
  } else if (scene === 'stage') {
    const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    bg.addColorStop(0, '#09051a');
    bg.addColorStop(1, '#1e1145');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Animated stage beams
    const pulse = mood === 'talking' ? 0.22 + audio * 0.2 : 0.16;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 3; i++) {
      const sway = Math.sin(t * 1.2 + i * 2.1) * 70;
      ctx.fillStyle =
        i === 0
          ? `rgba(236, 72, 153, ${pulse})`
          : i === 1
          ? `rgba(56, 189, 248, ${pulse})`
          : `rgba(168, 85, 247, ${pulse})`;
      ctx.beginPath();
      ctx.moveTo(120 + i * 200, 0);
      ctx.lineTo(40 + i * 190 + sway, CANVAS_H);
      ctx.lineTo(240 + i * 190 + sway, CANVAS_H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Stage floor
    ctx.fillStyle = '#140c2e';
    ctx.fillRect(0, CANVAS_H * 0.76, CANVAS_W, CANVAS_H * 0.24);
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, CANVAS_H * 0.76);
    ctx.lineTo(CANVAS_W, CANVAS_H * 0.76);
    ctx.stroke();
  } else if (scene === 'space') {
    const bg = ctx.createRadialGradient(320, 260, 40, 320, 340, 500);
    bg.addColorStop(0, '#1e1b4b');
    bg.addColorStop(1, '#030712');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Twinkling stars
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 173) % CANVAS_W);
      const sy = ((i * 97) % (CANVAS_H - 120));
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + i));
      ctx.fillStyle = `rgba(255, 255, 255, ${tw})`;
      ctx.beginPath();
      ctx.arc(sx, sy, (i % 3) + 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ringed planet
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(105, 120, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fbcfe8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(105, 122, 58, 13, -0.25, 0, Math.PI * 2);
    ctx.stroke();

    // Moon surface
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(320, CANVAS_H + 60, 440, 180, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  } else {
    // Park
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H * 0.72);
    sky.addColorStop(0, '#38bdf8');
    sky.addColorStop(1, '#bae6fd');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Sun
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(540, 92, 42, 0, Math.PI * 2);
    ctx.fill();

    // Clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    const drift = (t * 10) % (CANVAS_W + 160);
    drawCloud(ctx, drift - 80, 105, 1);
    drawCloud(ctx, ((drift + 320) % (CANVAS_W + 160)) - 80, 165, 0.75);

    // Grass hill
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.ellipse(320, CANVAS_H + 40, 480, 210, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.arc(24, -8, 28, 0, Math.PI * 2);
  ctx.arc(52, 0, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCharacterBody(
  ctx: CanvasRenderingContext2D,
  outfitColor: string,
  mood: CharacterMood,
  t: number,
  audio: number,
  breathe: number
) {
  // Legs & Shoes (origin is groundY)
  ctx.fillStyle = '#1e293b';
  roundRect(ctx, -56, -78, 38, 66, 14);
  ctx.fill();
  roundRect(ctx, 18, -78, 38, 66, 14);
  ctx.fill();

  // Sneakers
  ctx.fillStyle = '#f8fafc';
  roundRect(ctx, -68, -22, 54, 24, 12);
  ctx.fill();
  roundRect(ctx, 14, -22, 54, 24, 12);
  ctx.fill();
  ctx.fillStyle = outfitColor;
  roundRect(ctx, -68, -8, 54, 10, 5);
  ctx.fill();
  roundRect(ctx, 14, -8, 54, 10, 5);
  ctx.fill();

  // Arms (animated based on mood)
  const leftWave =
    mood === 'talking'
      ? Math.sin(t * 9) * (0.25 + audio * 0.5)
      : mood === 'giggling'
      ? Math.sin(t * 16) * 0.45
      : mood === 'surprised'
      ? -0.9
      : Math.sin(t * 2.4) * 0.06;

  const rightWave =
    mood === 'listening'
      ? -2.25 // Cupping ear!
      : mood === 'talking'
      ? -Math.sin(t * 9 + 1) * (0.25 + audio * 0.5)
      : mood === 'giggling'
      ? -Math.sin(t * 16) * 0.45
      : mood === 'surprised'
      ? 0.9
      : -Math.sin(t * 2.4) * 0.06;

  // Left Arm
  ctx.save();
  ctx.translate(-88, -215 + breathe);
  ctx.rotate(0.28 + leftWave);
  ctx.fillStyle = outfitColor;
  roundRect(ctx, -20, 0, 38, 106, 19);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Hand
  ctx.fillStyle = '#fcd5b5';
  ctx.beginPath();
  ctx.arc(0, 106, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Right Arm
  ctx.save();
  ctx.translate(88, -215 + breathe);
  ctx.rotate(-0.28 + rightWave);
  ctx.fillStyle = outfitColor;
  roundRect(ctx, -18, 0, 38, 106, 19);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Hand
  ctx.fillStyle = '#fcd5b5';
  ctx.beginPath();
  ctx.arc(0, 106, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Torso / Hoodie
  ctx.save();
  ctx.translate(0, breathe);
  const bodyGrad = ctx.createLinearGradient(-85, -245, 85, -60);
  bodyGrad.addColorStop(0, outfitColor);
  bodyGrad.addColorStop(1, shadeColor(outfitColor, -30));
  ctx.fillStyle = bodyGrad;
  roundRect(ctx, -88, -240, 176, 176, 56);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Hoodie pocket
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  roundRect(ctx, -48, -138, 96, 48, 18);
  ctx.fill();

  // Hoodie drawstrings
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-18, -225);
  ctx.lineTo(-22, -182);
  ctx.moveTo(18, -225);
  ctx.lineTo(22, -182);
  ctx.stroke();

  // Neck
  ctx.fillStyle = '#e6b89c';
  roundRect(ctx, -28, -268, 56, 42, 16);
  ctx.fill();
  ctx.restore();
}

function drawHeadFromPhotos(
  ctx: CanvasRenderingContext2D,
  cfg: CharacterConfig,
  images: Partial<Record<ExpressionKey, HTMLImageElement>>,
  mood: CharacterMood,
  audio: number,
  blinkAmount: number
) {
  const headRadiusX = 136;
  const headRadiusY = 152;

  // Pick base & overlay expressions
  const neutralImg =
    images.neutral || images.happy || images.talking || images.surprised;
  const talkingImg = images.talking || images.happy || neutralImg;
  const happyImg = images.happy || neutralImg;
  const surprisedImg = images.surprised || images.talking || neutralImg;

  let primaryImg = neutralImg;
  let primaryCrop: FaceCrop = cfg.photos.neutral.crop;
  let secondaryImg: HTMLImageElement | undefined;
  let secondaryCrop: FaceCrop | undefined;
  let blend = 0;

  if (mood === 'talking') {
    primaryImg = neutralImg;
    primaryCrop = getCropForImg(cfg, images, neutralImg);
    if (talkingImg && talkingImg !== neutralImg) {
      secondaryImg = talkingImg;
      secondaryCrop = getCropForImg(cfg, images, talkingImg);
      blend = Math.min(1, audio * 1.45);
    }
  } else if (mood === 'giggling') {
    primaryImg = happyImg;
    primaryCrop = getCropForImg(cfg, images, happyImg);
  } else if (mood === 'surprised' || mood === 'dizzy') {
    primaryImg = surprisedImg;
    primaryCrop = getCropForImg(cfg, images, surprisedImg);
  } else {
    primaryImg = neutralImg;
    primaryCrop = getCropForImg(cfg, images, neutralImg);
  }

  // Head silhouette clip
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, headRadiusX, headRadiusY, 0, 0, Math.PI * 2);
  ctx.clip();

  // Apply style filter
  ctx.filter = getStyleFilter(cfg.style);

  if (primaryImg && primaryImg.complete) {
    drawCroppedFace(ctx, primaryImg, primaryCrop, headRadiusX, headRadiusY);
  } else {
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(-headRadiusX, -headRadiusY, headRadiusX * 2, headRadiusY * 2);
  }

  if (secondaryImg && secondaryImg.complete && secondaryCrop && blend > 0.04) {
    ctx.globalAlpha = blend;
    drawCroppedFace(ctx, secondaryImg, secondaryCrop, headRadiusX, headRadiusY);
    ctx.globalAlpha = 1;
  }

  ctx.filter = 'none';

  // Subtle procedural blink eyelids when neutral/listening
  if (blinkAmount > 0.05 && (mood === 'idle' || mood === 'listening')) {
    ctx.fillStyle = 'rgba(224, 172, 138, 0.85)';
    const lidH = 26 * blinkAmount;
    ctx.beginPath();
    ctx.ellipse(-44, -22, 26, lidH, 0, 0, Math.PI * 2);
    ctx.ellipse(44, -22, 26, lidH, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rosy blush when giggling
  if (mood === 'giggling') {
    ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
    ctx.beginPath();
    ctx.ellipse(-66, 26, 24, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(66, 26, 24, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Inner rim highlight for 2.5D depth
  const rim = ctx.createRadialGradient(0, -18, 85, 0, 0, headRadiusY + 10);
  rim.addColorStop(0, 'rgba(255,255,255,0)');
  rim.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = rim;
  ctx.fillRect(-headRadiusX, -headRadiusY, headRadiusX * 2, headRadiusY * 2);

  ctx.restore();

  // Outer Stylized Head Border
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, headRadiusX, headRadiusY, 0, 0, Math.PI * 2);
  if (cfg.style === 'neon') {
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 6;
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 20;
  } else if (cfg.style === 'comic') {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 8;
  } else if (cfg.style === 'toon') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 5;
  } else {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 3;
  }
  ctx.stroke();
  ctx.restore();
}

function drawCroppedFace(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  crop: FaceCrop,
  rx: number,
  ry: number
) {
  const size = Math.max(rx, ry) * 2 * crop.scale;
  const dx = -size / 2 + crop.x * size;
  const dy = -size / 2 + crop.y * size;
  ctx.drawImage(img, dx, dy, size, size);
}

function getCropForImg(
  cfg: CharacterConfig,
  images: Partial<Record<ExpressionKey, HTMLImageElement>>,
  img?: HTMLImageElement
): FaceCrop {
  if (!img) return cfg.photos.neutral.crop;
  for (const k of ['neutral', 'talking', 'happy', 'surprised'] as ExpressionKey[]) {
    if (images[k] === img) return cfg.photos[k].crop;
  }
  return cfg.photos.neutral.crop;
}

function getStyleFilter(style: RenderStyle): string {
  switch (style) {
    case 'toon':
      return 'saturate(1.25) contrast(1.08) brightness(1.03)';
    case 'comic':
      return 'contrast(1.32) saturate(1.38)';
    case 'neon':
      return 'saturate(1.35) contrast(1.15) hue-rotate(-6deg)';
    case 'classic':
    default:
      return 'none';
  }
}

function drawAccessory(ctx: CanvasRenderingContext2D, accessory: Accessory, t: number) {
  if (accessory === 'none') return;

  if (accessory === 'sunglasses') {
    ctx.save();
    ctx.translate(0, -24);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 4;
    // Left lens
    roundRect(ctx, -96, -22, 82, 46, 14);
    ctx.fill();
    ctx.stroke();
    // Right lens
    roundRect(ctx, 14, -22, 82, 46, 14);
    ctx.fill();
    ctx.stroke();
    // Bridge
    ctx.beginPath();
    ctx.moveTo(-14, -6);
    ctx.lineTo(14, -6);
    ctx.stroke();
    // Glare
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-78, -10);
    ctx.lineTo(-56, 12);
    ctx.moveTo(32, -10);
    ctx.lineTo(54, 12);
    ctx.stroke();
    ctx.restore();
  } else if (accessory === 'crown') {
    ctx.save();
    ctx.translate(0, -158 + Math.sin(t * 3) * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-56, 18);
    ctx.lineTo(-68, -32);
    ctx.lineTo(-28, -4);
    ctx.lineTo(0, -48);
    ctx.lineTo(28, -4);
    ctx.lineTo(68, -32);
    ctx.lineTo(56, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Gems
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, -10, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(-34, -4, 5, 0, Math.PI * 2);
    ctx.arc(34, -4, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (accessory === 'headphones') {
    ctx.save();
    // Headband
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(0, -14, 146, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    // Ear cups
    ctx.fillStyle = '#ec4899';
    roundRect(ctx, -156, -42, 30, 82, 14);
    ctx.fill();
    roundRect(ctx, 126, -42, 30, 82, 14);
    ctx.fill();
    ctx.restore();
  } else if (accessory === 'partyhat') {
    ctx.save();
    ctx.translate(16, -150);
    ctx.rotate(0.14);
    ctx.fillStyle = '#8b5cf6';
    ctx.beginPath();
    ctx.moveTo(-46, 14);
    ctx.lineTo(0, -96);
    ctx.lineTo(46, 14);
    ctx.closePath();
    ctx.fill();
    // Stripes
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(-10, -24, 7, 0, Math.PI * 2);
    ctx.arc(14, -44, 6, 0, Math.PI * 2);
    ctx.arc(0, -98, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawMoodEffects(
  ctx: CanvasRenderingContext2D,
  mood: CharacterMood,
  t: number,
  audio: number
) {
  if (mood === 'dizzy') {
    for (let i = 0; i < 3; i++) {
      const angle = t * 4 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(angle) * 86;
      const sy = -168 + Math.sin(angle) * 20;
      ctx.font = '26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⭐', sx, sy);
    }
  } else if (mood === 'giggling') {
    ctx.font = 'bold 22px "Fredoka", sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText('Ha!', -130, -90 + Math.sin(t * 10) * 8);
    ctx.fillText('Hehe!', 110, -110 + Math.cos(t * 10) * 8);
  } else if (mood === 'surprised') {
    ctx.font = 'bold 44px "Fredoka", sans-serif';
    ctx.fillStyle = '#f87171';
    ctx.fillText('!', 130, -110);
  } else if (mood === 'listening') {
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
    ctx.lineWidth = 4;
    const r = 16 + audio * 28;
    ctx.beginPath();
    ctx.arc(154, 0, r, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(154, 0, r + 14, -0.7, 0.7);
    ctx.stroke();
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shadeColor(hex: string, amount: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, (num >> 16) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0x00ff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0x0000ff) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}
