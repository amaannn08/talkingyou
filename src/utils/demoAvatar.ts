import { ExpressionKey } from '../types/character';

/**
 * Generates 4 crisp procedural portrait data URLs for instant demoing
 * when the user doesn't have a webcam or photos handy.
 */
export function generateDemoPhotos(): Record<ExpressionKey, string> {
  const expressions: ExpressionKey[] = ['neutral', 'talking', 'happy', 'surprised'];
  const result = {} as Record<ExpressionKey, string>;

  for (const expr of expressions) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    // Warm studio backdrop
    const bgGrad = ctx.createRadialGradient(256, 220, 40, 256, 256, 360);
    bgGrad.addColorStop(0, '#fde68a');
    bgGrad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 512, 512);

    // Neck
    ctx.fillStyle = '#e0a985';
    ctx.fillRect(212, 370, 88, 120);

    // Ears
    ctx.fillStyle = '#eeb894';
    ctx.beginPath();
    ctx.ellipse(115, 265, 26, 42, -0.1, 0, Math.PI * 2);
    ctx.ellipse(397, 265, 26, 42, 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Head shape
    const skinGrad = ctx.createRadialGradient(236, 220, 30, 256, 260, 175);
    skinGrad.addColorStop(0, '#ffd8be');
    skinGrad.addColorStop(1, '#e8ae88');
    ctx.fillStyle = skinGrad;
    ctx.beginPath();
    ctx.ellipse(256, 262, 138, 165, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rosy cheeks
    ctx.fillStyle = 'rgba(244, 114, 182, 0.25)';
    ctx.beginPath();
    ctx.ellipse(172, 295, 26, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(340, 295, 26, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stylish hair
    ctx.fillStyle = '#2d1b14';
    ctx.beginPath();
    ctx.ellipse(256, 145, 146, 90, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(112, 210);
    ctx.quadraticCurveTo(130, 105, 256, 95);
    ctx.quadraticCurveTo(385, 105, 400, 210);
    ctx.quadraticCurveTo(350, 145, 275, 155);
    ctx.quadraticCurveTo(210, 125, 165, 168);
    ctx.quadraticCurveTo(130, 170, 112, 210);
    ctx.fill();

    // Eyebrows
    ctx.strokeStyle = '#2d1b14';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    const browLift = expr === 'surprised' ? -18 : expr === 'happy' ? -8 : 0;
    ctx.beginPath();
    ctx.moveTo(165, 206 + browLift);
    ctx.quadraticCurveTo(195, 192 + browLift, 224, 204 + browLift);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(288, 204 + browLift);
    ctx.quadraticCurveTo(317, 192 + browLift, 347, 206 + browLift);
    ctx.stroke();

    // Eyes
    const eyeHeight = expr === 'surprised' ? 28 : expr === 'happy' ? 18 : 22;
    for (const ex of [195, 317]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex, 240, 26, eyeHeight, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3b2f2f';
      ctx.beginPath();
      ctx.arc(ex, 240, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex, 240, 7, 0, Math.PI * 2);
      ctx.fill();

      // Catchlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 4, 235, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nose
    ctx.strokeStyle = '#c5835e';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(256, 250);
    ctx.quadraticCurveTo(270, 286, 252, 294);
    ctx.stroke();

    // Mouth per expression
    if (expr === 'neutral') {
      ctx.strokeStyle = '#9d4444';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(218, 342);
      ctx.quadraticCurveTo(256, 354, 294, 342);
      ctx.stroke();
    } else if (expr === 'happy') {
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.moveTo(205, 330);
      ctx.quadraticCurveTo(256, 395, 307, 330);
      ctx.closePath();
      ctx.fill();
      // Teeth
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(214, 333);
      ctx.lineTo(298, 333);
      ctx.quadraticCurveTo(256, 355, 214, 333);
      ctx.fill();
    } else if (expr === 'talking') {
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(256, 350, 34, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tongue
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(256, 366, 20, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Surprised
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(256, 354, 22, 30, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    result[expr] = canvas.toDataURL('image/png');
  }

  return result;
}
