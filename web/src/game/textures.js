import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Glossy Wii-era clean court floor texture with subtle tile grid & arcade lane lines
export function createFloorTexture(floorTint = '#eaf5fc', floorGrid = '#c2def2') {
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');

  // Base ceramic pearl gradient
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.5, floorTint);
  grad.addColorStop(1, '#dcebf7');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle tile grid (8x8)
  const step = size / 8;
  ctx.strokeStyle = floorGrid;
  ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    const p = i * step;
    ctx.globalAlpha = i % 2 === 0 ? 0.55 : 0.25;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Glossy diagonal sheen stripes reminiscent of Wii Sports menus
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#ffffff';
  for (let i = -2; i < 6; i++) {
    ctx.save();
    ctx.translate(i * 140, 0);
    ctx.transform(1, 0, -0.45, 1, 0, 0);
    ctx.fillRect(0, 0, 42, size);
    ctx.restore();
  }

  // Center subtle circular court mark
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = '#6dbff2';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(size / 2, size * 0.56, 108, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(size / 2, size * 0.56, 46, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Smooth bright Wii sky backdrop gradient texture
export function createSkyTexture(skyTop = '#58b8ff', skyMid = '#bce8ff', skyBottom = '#f2fbff') {
  const c = makeCanvas(64, 256);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, skyTop);
  g.addColorStop(0.55, skyMid);
  g.addColorStop(0.88, skyBottom);
  g.addColorStop(1.0, '#ffffff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);

  // Faint glossy sun halo at upper horizon
  const rad = ctx.createRadialGradient(32, 118, 2, 32, 118, 42);
  rad.addColorStop(0, 'rgba(255,255,255,0.65)');
  rad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 60, 64, 120);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Soft radial contact shadow blob under floating 3D objects
export function createBlobShadowTexture() {
  const size = 64;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(22, 62, 102, 0.38)');
  g.addColorStop(0.55, 'rgba(22, 62, 102, 0.16)');
  g.addColorStop(1, 'rgba(22, 62, 102, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// Glossy white top highlight decal for candy bricks
export function createBrickTopTexture(variant = 'normal') {
  const w = 128;
  const h = 64;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  // Subtle base brightness so vertex/material color tints cleanly
  ctx.fillStyle = '#ebebeb';
  ctx.fillRect(0, 0, w, h);

  // Soft beveled border
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Glossy curved pill highlight across top half
  const g = ctx.createLinearGradient(0, 6, 0, h * 0.58);
  g.addColorStop(0, 'rgba(255,255,255,0.72)');
  g.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(10, 7, w - 20, h * 0.44, 10);
  ctx.fill();

  if (variant === 'silver') {
    ctx.strokeStyle = 'rgba(90, 115, 145, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, h - 20);
  } else if (variant === 'cracked') {
    ctx.strokeStyle = 'rgba(35, 50, 72, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.28, 0);
    ctx.lineTo(w * 0.45, h * 0.46);
    ctx.lineTo(w * 0.36, h * 0.65);
    ctx.lineTo(w * 0.62, h);
    ctx.moveTo(w * 0.45, h * 0.46);
    ctx.lineTo(w * 0.72, h * 0.38);
    ctx.stroke();
  } else if (variant === 'gold') {
    // Riveted chrome bumper pattern
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14]].forEach(([rx, ry]) => {
      ctx.beginPath();
      ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (variant === 'bomb') {
    // Bold bright star icon
    ctx.fillStyle = '#fff59d';
    ctx.strokeStyle = '#6d1b00';
    ctx.lineWidth = 3;
    drawStar(ctx, w / 2, h / 2, 5, 20, 9);
    ctx.fill();
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawStar(ctx, cx, cy, spikes, outerR, innerR) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
}

// Capsule band texture with bold centered icon letter
export function createCapsuleTexture(color, accent, code) {
  const w = 128;
  const h = 64;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  // Bright glossy white ends with vivid center band
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, accent);
  g.addColorStop(0.5, color);
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 14, h);
  ctx.fillRect(w - 14, 0, 14, h);

  // Subtle horizontal gloss streak
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(14, 6, w - 28, 12);

  // Crisp letter badge on both front & back of the cylinder
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 4;
  ctx.fillText(code, w * 0.25, h * 0.54);
  ctx.fillText(code, w * 0.75, h * 0.54);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
