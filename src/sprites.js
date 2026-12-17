import { ITEMS } from './config.js';
import { analyzeAssemblySlots } from './game.js';
import { gridToScreen } from './iso.js';

const OUTLINE = '#341e12';

function getStationAssetKey(station) {
  if (station.type === 'source') return station.id; // wood_source, paint_source, fabric_source, spring_source
  if (station.type === 'processor') return station.kind; // carpentry, sewing
  if (station.type === 'assembly') return 'assembly';
  if (station.type === 'sleigh') return 'delivery_house';
  if (station.type === 'trash') return 'trash';
  return null;
}

function seededRand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Draw crisp mini vector item icon for glossy bubbles, assembly slots, and badges.
 */
export function drawItemIcon(ctx, itemId, x, y, r = 12) {
  ctx.save();
  ctx.translate(x, y);

  switch (itemId) {
    case 'wood': {
      ctx.fillStyle = '#8b4e24';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.85, -r * 0.42, r * 1.6, r * 0.84, r * 0.35);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#deb17b';
      ctx.beginPath();
      ctx.ellipse(r * 0.55, 0, r * 0.28, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'paint': {
      ctx.fillStyle = '#c8d0d8';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.58, -r * 0.45, r * 1.16, r * 1.08, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.42, r * 0.56, r * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-r * 0.2, -r * 0.1, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'fabric': {
      ctx.fillStyle = '#3b82f6';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.78, -r * 0.46, r * 1.56, r * 0.92, r * 0.35);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#bfdbfe';
      ctx.beginPath();
      ctx.ellipse(-r * 0.48, 0, r * 0.24, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#93c5fd';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.35);
      ctx.lineTo(r * 0.4, r * 0.35);
      ctx.stroke();
      break;
    }
    case 'spring': {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.ellipse(0, i * r * 0.32, r * 0.58, r * 0.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = '#dbe4ee';
      ctx.lineWidth = 2.1;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.ellipse(0, i * r * 0.32, r * 0.58, r * 0.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'car_base': {
      // Unpainted carved wooden car silhouette
      ctx.fillStyle = '#e4b172';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.78, r * 0.36);
      ctx.lineTo(-r * 0.78, -r * 0.08);
      ctx.lineTo(-r * 0.36, -r * 0.5);
      ctx.lineTo(r * 0.34, -r * 0.5);
      ctx.lineTo(r * 0.76, -r * 0.04);
      ctx.lineTo(r * 0.76, r * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#9c5c28';
      ctx.beginPath();
      ctx.arc(-r * 0.42, r * 0.38, r * 0.2, 0, Math.PI * 2);
      ctx.arc(r * 0.42, r * 0.38, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'horse_base': {
      // Cute carved wooden rocking horse silhouette (head + ear + arched neck + tail + rocker)
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.35;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.fillStyle = '#e4b172';

      ctx.beginPath();
      ctx.moveTo(-r * 0.68, r * 0.02);
      ctx.quadraticCurveTo(-r * 0.65, -r * 0.18, -r * 0.34, -r * 0.18);
      ctx.lineTo(r * 0.04, -r * 0.18);
      ctx.lineTo(r * 0.24, -r * 0.58);
      ctx.lineTo(r * 0.38, -r * 0.72); // cute ear tip
      ctx.lineTo(r * 0.44, -r * 0.56);
      ctx.lineTo(r * 0.74, -r * 0.38); // muzzle
      ctx.lineTo(r * 0.62, -r * 0.2);
      ctx.lineTo(r * 0.38, -r * 0.24);
      ctx.lineTo(r * 0.32, r * 0.36); // front leg
      ctx.lineTo(r * 0.12, r * 0.36);
      ctx.lineTo(r * 0.12, r * 0.12);
      ctx.lineTo(-r * 0.26, r * 0.12);
      ctx.lineTo(-r * 0.26, r * 0.36); // back leg
      ctx.lineTo(-r * 0.46, r * 0.36);
      ctx.lineTo(-r * 0.48, r * 0.08);
      ctx.lineTo(-r * 0.72, r * 0.18); // little wooden tail
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Classic curved wooden rocker
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.78, r * 0.38);
      ctx.quadraticCurveTo(0, r * 0.84, r * 0.78, r * 0.38);
      ctx.stroke();
      ctx.strokeStyle = '#a8642c';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-r * 0.78, r * 0.38);
      ctx.quadraticCurveTo(0, r * 0.84, r * 0.78, r * 0.38);
      ctx.stroke();
      break;
    }
    case 'train_base': {
      // Unpainted carved wooden train silhouette
      ctx.fillStyle = '#e4b172';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.76, -r * 0.1, r * 0.96, r * 0.48, r * 0.14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d49550';
      ctx.beginPath();
      ctx.roundRect(r * 0.12, -r * 0.46, r * 0.58, r * 0.84, r * 0.12);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-r * 0.56, -r * 0.48, r * 0.22, r * 0.38);
      ctx.strokeRect(-r * 0.56, -r * 0.48, r * 0.22, r * 0.38);
      break;
    }
    case 'nutcracker_base': {
      // Unpainted carved wooden soldier silhouette
      ctx.fillStyle = '#e4b172';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.34, -r * 0.72, r * 0.68, r * 0.34, r * 0.1);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -r * 0.16, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d49550';
      ctx.beginPath();
      ctx.roundRect(-r * 0.36, r * 0.1, r * 0.72, r * 0.56, r * 0.12);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'wood_part': {
      // Two equal-width angled planed wooden boards (clearly lumber planks, never a car silhouette)
      ctx.rotate(-0.24);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;

      // Bottom plank
      ctx.fillStyle = '#c97b38';
      ctx.beginPath();
      ctx.roundRect(-r * 0.82, r * 0.06, r * 1.64, r * 0.48, r * 0.14);
      ctx.fill();
      ctx.stroke();

      // Top plank (same width, lighter honey oak)
      ctx.fillStyle = '#f0c487';
      ctx.beginPath();
      ctx.roundRect(-r * 0.82, -r * 0.52, r * 1.64, r * 0.48, r * 0.14);
      ctx.fill();
      ctx.stroke();

      // Crisp wood grain lines
      ctx.strokeStyle = '#8b4e24';
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, -r * 0.28);
      ctx.lineTo(r * 0.26, -r * 0.28);
      ctx.moveTo(-r * 0.22, r * 0.3);
      ctx.lineTo(r * 0.54, r * 0.3);
      ctx.stroke();
      break;
    }
    case 'plush_part': {
      ctx.fillStyle = '#d49a6a';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, -r * 0.28, r * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, r * 0.28, r * 0.54, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#fff3e0';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.16, r * 0.2);
      ctx.lineTo(r * 0.16, r * 0.38);
      ctx.moveTo(r * 0.16, r * 0.2);
      ctx.lineTo(-r * 0.16, r * 0.38);
      ctx.stroke();
      break;
    }
    case 'car': {
      ctx.fillStyle = '#e63946';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, r * 0.35);
      ctx.lineTo(-r * 0.85, -r * 0.08);
      ctx.lineTo(-r * 0.4, -r * 0.12);
      ctx.lineTo(-r * 0.2, -r * 0.55);
      ctx.lineTo(r * 0.35, -r * 0.55);
      ctx.lineTo(r * 0.55, -r * 0.12);
      ctx.lineTo(r * 0.85, -r * 0.05);
      ctx.lineTo(r * 0.85, r * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#a8dadc';
      ctx.fillRect(-r * 0.15, -r * 0.42, r * 0.45, r * 0.26);

      ctx.fillStyle = '#2b2d42';
      ctx.beginPath();
      ctx.arc(-r * 0.48, r * 0.38, r * 0.24, 0, Math.PI * 2);
      ctx.arc(r * 0.48, r * 0.38, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(-r * 0.48, r * 0.38, r * 0.09, 0, Math.PI * 2);
      ctx.arc(r * 0.48, r * 0.38, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bear': {
      ctx.fillStyle = '#9c5a2d';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-r * 0.45, -r * 0.52, r * 0.24, 0, Math.PI * 2);
      ctx.arc(r * 0.45, -r * 0.52, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(0, r * 0.32, r * 0.52, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, -r * 0.22, r * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f3d5b5';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.12, r * 0.22, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#24160e';
      ctx.beginPath();
      ctx.arc(-r * 0.16, -r * 0.3, r * 0.06, 0, Math.PI * 2);
      ctx.arc(r * 0.16, -r * 0.3, r * 0.06, 0, Math.PI * 2);
      ctx.arc(0, -r * 0.15, r * 0.07, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.12, r * 0.24, r * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'train': {
      ctx.fillStyle = '#2a9d8f';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.8, -r * 0.22, r * 1.1, r * 0.6, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.roundRect(r * 0.1, -r * 0.62, r * 0.65, r * 1.0, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-r * 0.65, -r * 0.56, r * 0.26, r * 0.35);
      ctx.strokeRect(-r * 0.65, -r * 0.56, r * 0.26, r * 0.35);

      ctx.fillStyle = '#264653';
      ctx.beginPath();
      ctx.arc(-r * 0.45, r * 0.42, r * 0.22, 0, Math.PI * 2);
      ctx.arc(r * 0.05, r * 0.42, r * 0.22, 0, Math.PI * 2);
      ctx.arc(r * 0.52, r * 0.42, r * 0.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'horse': {
      ctx.fillStyle = '#b07a44';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.6, -r * 0.18, r * 1.1, r * 0.46, 3);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(r * 0.22, -r * 0.62, r * 0.45, r * 0.52, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e63946';
      ctx.fillRect(-r * 0.25, -r * 0.22, r * 0.4, r * 0.22);
      ctx.strokeStyle = '#7f4f24';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, r * 0.1, r * 0.72, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.stroke();
      break;
    }
    case 'doll': {
      ctx.fillStyle = '#e76f51';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.12);
      ctx.lineTo(r * 0.58, r * 0.65);
      ctx.lineTo(-r * 0.58, r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffcfa8';
      ctx.beginPath();
      ctx.arc(0, -r * 0.32, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-r * 0.26, -r * 0.72, r * 0.52, r * 0.18);
      break;
    }
    case 'robot': {
      ctx.fillStyle = '#457b9d';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.52, -r * 0.15, r * 1.04, r * 0.75, 3);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-r * 0.42, -r * 0.68, r * 0.84, r * 0.5, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(-r * 0.18, -r * 0.44, r * 0.11, 0, Math.PI * 2);
      ctx.arc(r * 0.18, -r * 0.44, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'drum': {
      ctx.fillStyle = '#d62828';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.65, -r * 0.35, r * 1.3, r * 0.82, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fdf4e3';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.32, r * 0.64, r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.1);
      ctx.lineTo(0, r * 0.35);
      ctx.lineTo(r * 0.5, -r * 0.1);
      ctx.stroke();
      break;
    }
    case 'music_box': {
      ctx.fillStyle = '#9b5de5';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.64, -r * 0.15, r * 1.28, r * 0.72, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-r * 0.68, -r * 0.24, r * 1.36, r * 0.16);
      ctx.fillStyle = '#f15bb5';
      ctx.beginPath();
      ctx.arc(0, -r * 0.5, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'nutcracker': {
      ctx.fillStyle = '#c1121f';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.38, -r * 0.08, r * 0.76, r * 0.72, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffcfa8';
      ctx.beginPath();
      ctx.arc(0, -r * 0.3, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#212529';
      ctx.fillRect(-r * 0.32, -r * 0.78, r * 0.64, r * 0.36);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-r * 0.34, -r * 0.46, r * 0.68, r * 0.1);
      break;
    }
    case 'jack_in_box': {
      ctx.fillStyle = '#2b9348';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.56, -r * 0.05, r * 1.12, r * 0.66, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-r * 0.56, r * 0.22, r * 1.12, r * 0.16);
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.arc(0, -r * 0.42, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    default: {
      const item = ITEMS[itemId];
      ctx.fillStyle = item?.color || '#ccc';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawGlossyBubble(ctx, x, y, radius, borderColor = '#3a86ff') {
  ctx.save();
  const grad = ctx.createRadialGradient(x - radius * 0.28, y - radius * 0.32, radius * 0.1, x, y, radius);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.7, '#eef6ff');
  grad.addColorStop(1, '#cbe3ff');

  ctx.fillStyle = grad;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = Math.max(2, radius * 0.14);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = Math.max(1.2, radius * 0.08);
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.78, -Math.PI * 0.8, -Math.PI * 0.2);
  ctx.stroke();
  ctx.restore();
}

function drawSnowyPineTree(ctx, x, y, scale, time, seed = 1) {
  ctx.save();
  ctx.translate(x, y);

  // Soft shadow
  ctx.fillStyle = 'rgba(70, 95, 118, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 4 * scale, 24 * scale, 9 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.fillStyle = '#5c3419';
  ctx.strokeStyle = '#2d1709';
  ctx.lineWidth = 1.6;
  ctx.fillRect(-6 * scale, -14 * scale, 12 * scale, 18 * scale);
  ctx.strokeRect(-6 * scale, -14 * scale, 12 * scale, 18 * scale);

  // Three snowy foliage tiers
  const tiers = [
    { baseY: -10 * scale, w: 30 * scale, h: 32 * scale },
    { baseY: -28 * scale, w: 24 * scale, h: 28 * scale },
    { baseY: -44 * scale, w: 17 * scale, h: 24 * scale },
  ];

  for (const t of tiers) {
    ctx.fillStyle = '#2b5e47';
    ctx.strokeStyle = '#173828';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, t.baseY - t.h);
    ctx.lineTo(t.w, t.baseY);
    ctx.quadraticCurveTo(0, t.baseY + 7 * scale, -t.w, t.baseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Snow frosting on top half of tier
    ctx.fillStyle = '#f2f9fe';
    ctx.beginPath();
    ctx.moveTo(0, t.baseY - t.h);
    ctx.lineTo(t.w * 0.62, t.baseY - t.h * 0.34);
    ctx.quadraticCurveTo(t.w * 0.28, t.baseY - t.h * 0.16, 0, t.baseY - t.h * 0.28);
    ctx.quadraticCurveTo(-t.w * 0.28, t.baseY - t.h * 0.16, -t.w * 0.62, t.baseY - t.h * 0.34);
    ctx.closePath();
    ctx.fill();
  }

  // Twinkling fairy lights
  const colors = ['#ffd166', '#ff6b6b', '#72efdd', '#ffbe0b'];
  for (let i = 0; i < 4; i++) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 4 + seed * 3 + i * 1.6);
    const lx = (i % 2 === 0 ? -1 : 1) * (8 - i * 1.4) * scale;
    const ly = (-16 - i * 10) * scale;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = colors[(i + seed) % colors.length];
    ctx.beginPath();
    ctx.arc(lx, ly, 2.4 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawCobblestoneStrip(ctx, x1, y1, x2, y2, stoneSize, seedBase) {
  ctx.save();
  // Soft snow-mortar bed
  ctx.fillStyle = 'rgba(130, 146, 162, 0.35)';
  ctx.beginPath();
  ctx.roundRect(x1, y1, x2 - x1, y2 - y1, stoneSize * 0.5);
  ctx.fill();

  const cols = Math.max(1, Math.floor((x2 - x1) / stoneSize));
  const rows = Math.max(1, Math.floor((y2 - y1) / (stoneSize * 0.85)));
  const cellW = (x2 - x1) / cols;
  const cellH = (y2 - y1) / rows;
  const palette = ['#a4b0bc', '#95a3b3', '#b3bec9', '#8a98a8'];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const seed = seedBase + r * 31 + c * 17;
      const jitterX = (seededRand(seed) - 0.5) * cellW * 0.16 + (r % 2 === 0 ? 0 : cellW * 0.12);
      const jitterY = (seededRand(seed + 1) - 0.5) * cellH * 0.14;
      const cx = x1 + (c + 0.5) * cellW + jitterX;
      const cy = y1 + (r + 0.5) * cellH + jitterY;
      if (cx < x1 + 4 || cx > x2 - 4 || cy < y1 + 4 || cy > y2 - 4) continue;

      const rx = cellW * (0.37 + seededRand(seed + 2) * 0.08);
      const ry = cellH * (0.35 + seededRand(seed + 3) * 0.08);
      const col = palette[Math.floor(seededRand(seed + 4) * palette.length)];

      ctx.fillStyle = col;
      ctx.strokeStyle = '#687584';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, (seededRand(seed + 5) - 0.5) * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Top highlight on stone
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.2, cy - ry * 0.24, rx * 0.45, ry * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawCandyCaneFence(ctx, x1, y1, x2, y2, s) {
  ctx.save();
  const vertical = Math.abs(x2 - x1) < Math.abs(y2 - y1);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const postCount = Math.max(3, Math.floor(len / (22 * s)));

  // Horizontal/vertical rails
  ctx.strokeStyle = '#d62828';
  ctx.lineWidth = 5 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1 - 8 * s);
  ctx.lineTo(x2, y2 - 8 * s);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5 * s;
  ctx.setLineDash([7 * s, 7 * s]);
  ctx.beginPath();
  ctx.moveTo(x1, y1 - 8 * s);
  ctx.lineTo(x2, y2 - 8 * s);
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = 0; i <= postCount; i++) {
    const t = i / postCount;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    const w = vertical ? 6 * s : 6 * s;
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#d62828';
    ctx.strokeStyle = '#4a1c1c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px - w / 2, py - 15 * s, w, 16 * s, 3 * s);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawWoodenPicketFence(ctx, x1, y1, x2, y2, s) {
  ctx.save();
  const len = Math.hypot(x2 - x1, y2 - y1);
  const postCount = Math.max(3, Math.floor(len / (20 * s)));

  ctx.strokeStyle = '#7f4f24';
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.moveTo(x1, y1 - 7 * s);
  ctx.lineTo(x2, y2 - 7 * s);
  ctx.stroke();

  for (let i = 0; i <= postCount; i++) {
    const t = i / postCount;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    ctx.fillStyle = '#9c6644';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(px - 3.2 * s, py - 14 * s, 6.4 * s, 15 * s, 2.5 * s);
    ctx.fill();
    ctx.stroke();
    // Tiny snow cap
    ctx.fillStyle = '#f2f9fe';
    ctx.beginPath();
    ctx.ellipse(px, py - 14 * s, 3.5 * s, 1.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawStreetLamp(ctx, x, y, s, time) {
  ctx.save();
  ctx.translate(x, y);

  // Warm golden glow halo
  const pulse = 0.24 + 0.05 * Math.sin(time * 3);
  const halo = ctx.createRadialGradient(0, -48 * s, 4 * s, 0, -48 * s, 42 * s);
  halo.addColorStop(0, `rgba(255, 214, 102, ${pulse + 0.18})`);
  halo.addColorStop(1, 'rgba(255, 214, 102, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -48 * s, 42 * s, 0, Math.PI * 2);
  ctx.fill();

  // Iron post
  ctx.fillStyle = '#2b2d42';
  ctx.strokeStyle = '#141520';
  ctx.lineWidth = 1.4;
  ctx.fillRect(-3 * s, -44 * s, 6 * s, 44 * s);
  ctx.strokeRect(-3 * s, -44 * s, 6 * s, 44 * s);

  // Lantern head
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.roundRect(-7 * s, -56 * s, 14 * s, 13 * s, 3 * s);
  ctx.fill();
  ctx.stroke();

  // Lantern roof
  ctx.fillStyle = '#2b2d42';
  ctx.beginPath();
  ctx.moveTo(-10 * s, -55 * s);
  ctx.lineTo(0, -64 * s);
  ctx.lineTo(10 * s, -55 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawSnowmanAndGifts(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);

  // Cute snowman
  ctx.fillStyle = 'rgba(70, 95, 118, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 6 * s, 16 * s, 6 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#7b93a8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, -6 * s, 13 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -23 * s, 9.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Red scarf
  ctx.fillStyle = '#e63946';
  ctx.beginPath();
  ctx.roundRect(-9 * s, -17 * s, 18 * s, 4.5 * s, 2 * s);
  ctx.fill();

  // Carrot nose & coal eyes
  ctx.fillStyle = '#f77f00';
  ctx.beginPath();
  ctx.moveTo(0, -23 * s);
  ctx.lineTo(6 * s, -21.5 * s);
  ctx.lineTo(0, -20 * s);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#212529';
  ctx.beginPath();
  ctx.arc(-3 * s, -26 * s, 1.3 * s, 0, Math.PI * 2);
  ctx.arc(3 * s, -26 * s, 1.3 * s, 0, Math.PI * 2);
  ctx.fill();

  // Gift boxes next to snowman
  const drawGift = (gx, gy, w, h, boxCol, ribCol) => {
    ctx.fillStyle = boxCol;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(gx, gy, w, h, 2.5 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ribCol;
    ctx.fillRect(gx + w * 0.4, gy, w * 0.2, h);
    ctx.fillRect(gx, gy + h * 0.38, w, h * 0.22);
  };
  drawGift(16 * s, -6 * s, 15 * s, 13 * s, '#e63946', '#ffd166');
  drawGift(-28 * s, -4 * s, 14 * s, 12 * s, '#2a9d8f', '#ff6b6b');

  ctx.restore();
}

export function drawFloorAndWalls(ctx, vp, time, assets = null) {
  ctx.save();
  const s = vp.scale;
  const horizonPt = gridToScreen(0, 1.65, vp);
  const horizonY = Math.max(70, horizonPt.y);

  // 1. Crisp Winter Sky & Rolling Snow Horizon
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  skyGrad.addColorStop(0, '#8fbdd8');
  skyGrad.addColorStop(0.65, '#cbe3f0');
  skyGrad.addColorStop(1, '#e8f4fa');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, vp.width, horizonY + 10);

  // Rolling distant snow hills
  ctx.fillStyle = '#f2f9fe';
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 4);
  ctx.quadraticCurveTo(vp.width * 0.25, horizonY - 26 * s, vp.width * 0.52, horizonY - 4 * s);
  ctx.quadraticCurveTo(vp.width * 0.78, horizonY - 24 * s, vp.width, horizonY);
  ctx.lineTo(vp.width, horizonY + 16);
  ctx.lineTo(0, horizonY + 16);
  ctx.closePath();
  ctx.fill();

  // Snowy Courtyard Ground
  const groundGrad = ctx.createLinearGradient(0, horizonY, 0, vp.height);
  groundGrad.addColorStop(0, '#eaf4fa');
  groundGrad.addColorStop(0.6, '#dfeef7');
  groundGrad.addColorStop(1, '#d3e5f2');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizonY, vp.width, vp.height - horizonY);

  // 2. Pine Forest Skyline along the snowy horizon (left & right of the central cottage)
  const treeCount = Math.max(10, Math.floor(vp.width / (85 * s)));
  for (let i = 0; i <= treeCount; i++) {
    const tx = (vp.width * (i + 0.35)) / (treeCount + 0.7);
    const cottageCenter = gridToScreen(3.5, 1.0, vp);
    if (Math.abs(tx - cottageCenter.x) < vp.tileW * 1.35) continue;
    const ty = horizonY - 2 * s + (i % 2) * 8 * s;
    drawSnowyPineTree(ctx, tx, ty, s * (0.95 + (i % 3) * 0.1), time, i);
  }

  // Side framing pine trees
  drawSnowyPineTree(ctx, 26 * s, horizonY + vp.tileH * 2.1, s * 1.05, time, 21);
  drawSnowyPineTree(ctx, vp.width - 26 * s, horizonY + vp.tileH * 2.1, s * 1.05, time, 22);

  // 3. Decorative Top-Right Sleigh Paddock (gx: 7.15..9.35, gy: 0.9..2.15)
  const padA = gridToScreen(7.15, 0.9, vp);
  const padB = gridToScreen(9.35, 2.15, vp);
  drawWoodenPicketFence(ctx, padA.x, padA.y, padB.x, padA.y, s);
  drawWoodenPicketFence(ctx, padA.x, padA.y, padA.x, padB.y, s);
  drawWoodenPicketFence(ctx, padB.x, padA.y, padB.x, padB.y, s);

  const sleighImg = assets?.get('sleigh');
  if (sleighImg) {
    const sc = gridToScreen(8.25, 1.68, vp);
    const maxW = vp.tileW * 1.48;
    const ratio = sleighImg.naturalWidth / sleighImg.naturalHeight;
    const dw = maxW;
    const dh = maxW / ratio;
    ctx.fillStyle = 'rgba(70, 95, 118, 0.28)';
    ctx.beginPath();
    ctx.ellipse(sc.x, sc.y + 8 * s, dw * 0.42, dh * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(sleighImg, sc.x - dw / 2, sc.y - dh + 14 * s, dw, dh);
  }

  // 4. Three Honey-Oak Wooden Work Decks
  const pattern = assets?.getFloorPattern(ctx);
  const drawTimberDeck = (gx1, gy1, gx2, gy2, radius) => {
    const p1 = gridToScreen(gx1, gy1, vp);
    const p2 = gridToScreen(gx2, gy2, vp);
    const x = p1.x;
    const y = p1.y;
    const w = p2.x - p1.x;
    const h = p2.y - p1.y;

    ctx.fillStyle = 'rgba(65, 88, 112, 0.25)';
    ctx.beginPath();
    ctx.roundRect(x + 2 * s, y + 6 * s, w, h, radius);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.clip();
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(x, y, w, h);
    } else {
      ctx.fillStyle = '#c88c52';
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();

    ctx.strokeStyle = '#6b3e1b';
    ctx.lineWidth = 3.6 * s;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.roundRect(x - 2 * s, y - 2 * s, w + 4 * s, h + 4 * s, radius + 2 * s);
    ctx.stroke();

    return { x, y, w, h };
  };

  // Upper-Left Carpentry Deck
  const dUL = drawTimberDeck(0.35, 1.85, 2.88, 3.85, 12 * s);
  drawCandyCaneFence(ctx, dUL.x + 8 * s, dUL.y + dUL.h, dUL.x + dUL.w - 8 * s, dUL.y + dUL.h, s);

  // Upper-Right Assembly Deck
  const dUR = drawTimberDeck(4.55, 1.85, 9.35, 3.85, 12 * s);
  drawCandyCaneFence(ctx, dUR.x + dUR.w - 6 * s, dUR.y + 8 * s, dUR.x + dUR.w - 6 * s, dUR.y + dUR.h - 6 * s, s);

  // Lower Craft & Materials Deck
  const dLow = drawTimberDeck(0.55, 5.35, 6.45, 8.05, 14 * s);
  drawWoodenPicketFence(ctx, dLow.x + 10 * s, dLow.y + dLow.h, dLow.x + dLow.w - 10 * s, dLow.y + dLow.h, s);

  // 5. Rounded Cobblestone Crossroads
  const stoneSize = 24 * s;
  // Vertical path from Casa de Entrega
  const vTop = gridToScreen(2.98, 1.75, vp);
  const vBot = gridToScreen(4.05, 4.02, vp);
  drawCobblestoneStrip(ctx, vTop.x, vTop.y, vBot.x, vBot.y, stoneSize, 100);

  // Main horizontal cobblestone avenue across viewport
  const hTop = gridToScreen(0, 3.98, vp);
  const hBot = gridToScreen(10, 5.15, vp);
  drawCobblestoneStrip(ctx, 0, hTop.y, vp.width, hBot.y, stoneSize, 300);

  // Lower-right vertical cobblestone path
  const lvTop = gridToScreen(6.62, 5.05, vp);
  const lvBot = gridToScreen(7.52, 9.1, vp);
  drawCobblestoneStrip(ctx, lvTop.x, lvTop.y, lvBot.x, vp.height, stoneSize, 700);

  // 6. Atmospheric Props: Streetlamps, Snowman & Gifts, Corner Pines
  const lampL = gridToScreen(0.25, 3.88, vp);
  const lampR = gridToScreen(9.75, 3.88, vp);
  drawStreetLamp(ctx, lampL.x, lampL.y, s, time);
  drawStreetLamp(ctx, lampR.x, lampR.y, s, time);

  // Bottom-right snowy nook fence + snowman & gifts
  const nookA = gridToScreen(7.65, 5.45, vp);
  const nookB = gridToScreen(9.45, 8.05, vp);
  drawWoodenPicketFence(ctx, nookA.x, nookB.y, nookB.x, nookB.y, s);
  const snowSpot = gridToScreen(8.75, 7.62, vp);
  drawSnowmanAndGifts(ctx, snowSpot.x, snowSpot.y, s);

  // Subtle foreground corner pine trees
  drawSnowyPineTree(ctx, 28 * s, vp.height - 16 * s, s * 1.15, time, 31);
  drawSnowyPineTree(ctx, vp.width - 28 * s, vp.height - 16 * s, s * 1.15, time, 32);

  ctx.restore();
}

export function drawStation(ctx, station, vp, time, isHovered, assets = null) {
  if (!station.unlocked) return;

  const center = gridToScreen(station.gx + 0.5, station.gy + 0.5, vp);
  const s = vp.scale;
  const cx = center.x;
  const cy = center.y;

  ctx.save();

  // Hover or ready ring on floor
  if (isHovered) {
    ctx.fillStyle = 'rgba(255, 224, 102, 0.32)';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 8 * s, vp.tileW * 0.56, vp.tileH * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (station.state === 'ready') {
    const pulse = 0.22 + 0.16 * Math.sin(time * 5.2);
    ctx.fillStyle = `rgba(128, 237, 153, ${pulse})`;
    ctx.strokeStyle = '#80ed99';
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 8 * s, vp.tileW * 0.54, vp.tileH * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const isHouse = station.type === 'sleigh';

  // Grounded snow-bank & porch foundation for the grand cottage, or contact shadow for benches
  if (isHouse) {
    ctx.fillStyle = 'rgba(244, 250, 255, 0.9)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 20 * s, vp.tileW * 0.95, vp.tileH * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(25, 32, 45, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 18 * s, vp.tileW * 0.85, vp.tileH * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(25, 12, 5, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 16 * s, vp.tileW * 0.44, vp.tileH * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw PNG sprite if loaded
  const assetKey = getStationAssetKey(station);
  const img = assetKey ? assets?.get(assetKey) : null;

  let wobbleX = 0;
  let wobbleScale = 1;
  if (station.state === 'processing') {
    wobbleX = Math.sin(time * 24) * 1.5 * s;
    wobbleScale = 1 + Math.sin(time * 12) * 0.025;
  }

  if (img) {
    let sizeMult = 1.15;
    if (station.type === 'sleigh') sizeMult = 2.15;
    else if (station.id === 'wood_source' || station.id === 'spring_source' || station.type === 'trash') sizeMult = 1.05;

    const targetMax = vp.tileW * sizeMult;
    const ratio = img.naturalWidth / img.naturalHeight;
    let drawW = targetMax;
    let drawH = targetMax / ratio;
    if (drawH > targetMax) {
      drawH = targetMax;
      drawW = targetMax * ratio;
    }
    drawW *= wobbleScale;
    drawH *= wobbleScale;
    const anchorY = cy + (isHouse ? 24 * s : 20 * s);
    ctx.drawImage(img, cx - drawW / 2 + wobbleX, anchorY - drawH, drawW, drawH);

    // Gentle animated chimney smoke puffs above Casa de Entrega
    if (isHouse) {
      for (let i = 0; i < 3; i++) {
        const phase = ((time * 0.45 + i * 0.33) % 1);
        const sx = cx - drawW * 0.22 + Math.sin(phase * 4 + i) * 5 * s;
        const sy = anchorY - drawH - phase * 26 * s;
        ctx.fillStyle = `rgba(255, 255, 255, ${(1 - phase) * 0.45})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (4 + phase * 6) * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    ctx.fillStyle = '#8d5524';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - 28 * s, cy - 26 * s, 56 * s, 44 * s, 8 * s);
    ctx.fill();
    ctx.stroke();
  }

  // Assembly slots & next-piece hint on top of the bench
  if (station.type === 'assembly' && station.state === 'idle' && station.slots.length > 0) {
    station.slots.forEach((itemId, idx) => {
      const ox = (idx - (station.slots.length - 1) / 2) * 26 * s;
      const oy = cy - 36 * s;
      drawGlossyBubble(ctx, cx + ox, oy, 13 * s, '#2b9348');
      drawItemIcon(ctx, itemId, cx + ox, oy, 9 * s);
    });

    const analysis = analyzeAssemblySlots(station.slots);
    const hints = [...analysis.validNextItems];
    if (hints.length > 0) {
      const hintX = cx;
      const hintY = cy - 62 * s;
      ctx.fillStyle = 'rgba(20, 33, 61, 0.88)';
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.roundRect(hintX - 25 * s, hintY - 11 * s, 50 * s, 22 * s, 9 * s);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd166';
      ctx.font = `800 ${Math.round(10 * s)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+', hintX - 12 * s, hintY);
      drawItemIcon(ctx, hints[0], hintX + 7 * s, hintY, 7.5 * s);
    }
  } else if (station.type === 'assembly' && station.state === 'processing' && station.assemblingToy) {
    const wiggle = Math.sin(time * 18) * 2 * s;
    drawGlossyBubble(ctx, cx + wiggle, cy - 38 * s, 14 * s, '#e9c46a');
    drawItemIcon(ctx, station.assemblingToy, cx + wiggle, cy - 38 * s, 9.5 * s);
  }

  // Processing progress bar
  if (station.state === 'processing' && station.totalTime > 0) {
    const ratio = Math.min(1, station.progress / station.totalTime);
    const barW = 54 * s;
    const barH = 9 * s;
    const bx = cx - barW / 2;
    const by = cy - 62 * s;

    ctx.fillStyle = 'rgba(28, 16, 8, 0.88)';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.roundRect(bx - 1.5, by - 1.5, barW + 3, barH + 3, 5 * s);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ratio > 0.75 ? '#80ed99' : '#ffd166';
    ctx.beginPath();
    ctx.roundRect(bx, by, Math.max(4, barW * ratio), barH, 3.5 * s);
    ctx.fill();
  }

  // Ready item floating glossy bubble
  if (station.state === 'ready' && station.readyItem) {
    const bob = Math.sin(time * 5.4) * 3.8 * s;
    const bx = cx;
    const by = cy - 58 * s + bob;
    drawGlossyBubble(ctx, bx, by, 18 * s, '#2b9348');
    drawItemIcon(ctx, station.readyItem, bx, by, 12 * s);
  }

  ctx.restore();
}

function drawElfBackView(ctx, spriteH, isWalking, walkPhase) {
  const h = spriteH;
  const s = h / 100;
  const stride = isWalking ? Math.sin(walkPhase) * 4.5 * s : 0;
  const armSwing = isWalking ? Math.sin(walkPhase) * 3.5 * s : 0;

  ctx.save();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1.5, 2.2 * s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Boots
  ctx.fillStyle = '#5c3419';
  ctx.beginPath();
  ctx.ellipse(-9 * s, -4 * s + stride * 0.5, 6.2 * s, 4.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(9 * s, -4 * s - stride * 0.5, 6.2 * s, 4.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Striped stockings
  ctx.fillStyle = '#c1121f';
  ctx.fillRect(-13 * s, -15 * s, 8 * s, 9 * s);
  ctx.strokeRect(-13 * s, -15 * s, 8 * s, 9 * s);
  ctx.fillRect(5 * s, -15 * s, 8 * s, 9 * s);
  ctx.strokeRect(5 * s, -15 * s, 8 * s, 9 * s);

  // Red-and-white striped sleeves
  for (const side of [-1, 1]) {
    const swing = side === -1 ? armSwing : -armSwing;
    ctx.save();
    ctx.translate(side * 19 * s, -44 * s + swing * 0.4);
    ctx.rotate(side * -0.25);
    ctx.fillStyle = '#d62828';
    ctx.beginPath();
    ctx.roundRect(-4.5 * s, 0, 9 * s, 18 * s, 4 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8f9fa';
    ctx.fillRect(-4 * s, 5 * s, 8 * s, 3.5 * s);
    ctx.fillRect(-4 * s, 11 * s, 8 * s, 3.5 * s);
    ctx.fillStyle = '#f6c39b';
    ctx.beginPath();
    ctx.arc(0, 19 * s, 4.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Green tunic back
  ctx.fillStyle = '#2b9348';
  ctx.beginPath();
  ctx.moveTo(-14 * s, -48 * s);
  ctx.lineTo(14 * s, -48 * s);
  ctx.lineTo(20 * s, -16 * s);
  ctx.quadraticCurveTo(0, -12 * s, -20 * s, -16 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Belt across back
  ctx.fillStyle = '#4f2c17';
  ctx.beginPath();
  ctx.roundRect(-16 * s, -34 * s, 32 * s, 6.5 * s, 2 * s);
  ctx.fill();
  ctx.stroke();

  // Collar trim
  ctx.fillStyle = '#38b000';
  ctx.beginPath();
  ctx.moveTo(-13 * s, -48 * s);
  ctx.lineTo(0, -40 * s);
  ctx.lineTo(13 * s, -48 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ears
  ctx.fillStyle = '#f4bc92';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 12 * s, -62 * s);
    ctx.lineTo(side * 21 * s, -66 * s);
    ctx.lineTo(side * 13 * s, -55 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Back of head
  ctx.fillStyle = '#6f3e1e';
  ctx.beginPath();
  ctx.arc(0, -61 * s, 14 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Santa hat
  ctx.fillStyle = '#d62828';
  ctx.beginPath();
  ctx.moveTo(-16 * s, -66 * s);
  ctx.quadraticCurveTo(-4 * s, -99 * s, 11 * s, -91 * s);
  ctx.quadraticCurveTo(18 * s, -84 * s, 16 * s, -66 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8f9fa';
  ctx.beginPath();
  ctx.roundRect(-17 * s, -70 * s, 34 * s, 8.5 * s, 4.2 * s);
  ctx.fill();
  ctx.stroke();

  const pomBob = isWalking ? Math.cos(walkPhase) * 2.2 * s : 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(9 * s, -80 * s + pomBob, 5.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawToyWagon(ctx, dir, s, tray) {
  ctx.save();
  ctx.translate(dir * 26 * s, 4 * s);

  // Handle to elf
  ctx.strokeStyle = '#6b3e1b';
  ctx.lineWidth = 2.4 * s;
  ctx.beginPath();
  ctx.moveTo(-dir * 12 * s, -6 * s);
  ctx.lineTo(-dir * 22 * s, -14 * s);
  ctx.stroke();

  // Wooden wagon bed
  ctx.fillStyle = '#b07a44';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-14 * s, -11 * s, 28 * s, 12 * s, 3 * s);
  ctx.fill();
  ctx.stroke();

  // Mini item icons inside wagon
  const showCount = Math.min(2, tray.length);
  for (let i = 0; i < showCount; i++) {
    const ix = (i - (showCount - 1) / 2) * 11 * s;
    drawItemIcon(ctx, tray[i], ix, -14 * s, 6.5 * s);
  }

  // Wheels
  ctx.fillStyle = '#5c3419';
  ctx.beginPath();
  ctx.arc(-8 * s, 3 * s, 4.5 * s, 0, Math.PI * 2);
  ctx.arc(8 * s, 3 * s, 4.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawElf(ctx, elf, vp, time, assets = null) {
  const pos = gridToScreen(elf.gx + 0.5, elf.gy + 0.5, vp);
  const s = vp.scale;
  const isWalking = elf.path.length > 0;
  const walkBob = isWalking ? Math.abs(Math.sin(elf.walkPhase)) * 6 * s : Math.sin(elf.bobPhase) * 1.4 * s;
  const tilt = isWalking ? Math.sin(elf.walkPhase) * 0.06 : 0;

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // Soft ground shadow
  ctx.fillStyle = 'rgba(20, 10, 5, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0, 10 * s, 17 * s, 8 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cute miniature wooden toy wagon when carrying items horizontally
  if (elf.tray.length > 0 && (elf.facing === 'e' || elf.facing === 'w')) {
    drawToyWagon(ctx, elf.facing === 'e' ? 1 : -1, s, elf.tray);
  }

  const img = assets?.get('elf');
  const spriteH = vp.tileH * 1.42;

  ctx.save();
  ctx.translate(0, -walkBob + 10 * s);
  ctx.rotate(tilt);

  if (elf.facing === 'n') {
    drawElfBackView(ctx, spriteH, isWalking, elf.walkPhase);
  } else {
    if (elf.facing === 'w') {
      ctx.scale(-1, 1);
    }

    if (img) {
      const ratio = img.naturalWidth / img.naturalHeight;
      const drawH = spriteH;
      const drawW = drawH * ratio;
      ctx.drawImage(img, -drawW / 2, -drawH, drawW, drawH);
    } else {
      ctx.fillStyle = '#2b9348';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -24 * s, 14 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();

  // Held tray items floating neatly above elf's head
  if (elf.tray.length > 0) {
    const spacing = 25 * s;
    const startX = -((elf.tray.length - 1) * spacing) / 2;
    const bubbleY = -spriteH - walkBob - 8 * s;
    elf.tray.forEach((itemId, idx) => {
      const ix = startX + idx * spacing;
      drawGlossyBubble(ctx, ix, bubbleY, 12 * s, '#3a86ff');
      drawItemIcon(ctx, itemId, ix, bubbleY, 8 * s);
    });
  }

  ctx.restore();
}
