import { computeViewport, gridToScreen } from './iso.js';
import { drawElf, drawFloorAndWalls, drawStation } from './sprites.js';

export class WorkshopRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.vp = computeViewport(960, 640);
    this.snowflakes = Array.from({ length: 54 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.5 + Math.random() * 2.2,
      speed: 0.035 + Math.random() * 0.045,
      drift: Math.random() * Math.PI * 2,
    }));
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(320, Math.floor(rect.height));
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.vp = computeViewport(w, h);
  }

  _drawQueueBadges(ctx, game) {
    const badgesByStation = new Map();
    let orderNum = 1;

    if (game.elf.activeTargetStationId) {
      badgesByStation.set(game.elf.activeTargetStationId, [orderNum++]);
    }
    for (const id of game.actionQueue) {
      if (!badgesByStation.has(id)) badgesByStation.set(id, []);
      badgesByStation.get(id).push(orderNum++);
    }

    const s = this.vp.scale;
    for (const [stationId, nums] of badgesByStation.entries()) {
      const st = game.getStation(stationId);
      if (!st) continue;
      const pos = gridToScreen(st.gx + 0.5, st.gy + 0.5, this.vp);
      const label = nums.join(',');
      const padW = Math.max(24 * s, (12 + label.length * 7.5) * s);
      const bx = pos.x + 28 * s;
      const by = pos.y - 34 * s;

      ctx.save();
      ctx.fillStyle = '#c1121f';
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.2 * s;
      ctx.beginPath();
      ctx.roundRect(bx - padW / 2, by - 12 * s, padW, 24 * s, 12 * s);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(11.5 * s)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx, by + 0.5);
      ctx.restore();
    }
  }

  _drawParticlesAndTexts(ctx, game) {
    const s = this.vp.scale;

    for (const p of game.particles) {
      const pos = gridToScreen(p.gx, p.gy, this.vp);
      const alpha = Math.max(0, 1 - p.age / p.duration);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - p.z * 18 * s, p.size * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const ft of game.floatingTexts) {
      const pos = gridToScreen(ft.gx, ft.gy, this.vp);
      const t = ft.age / ft.duration;
      const alpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
      const rise = t * 34 * s;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(14 * s)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.8 * s;
      ctx.strokeStyle = 'rgba(20, 12, 8, 0.9)';
      ctx.strokeText(ft.text, pos.x, pos.y - 46 * s - rise);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pos.x, pos.y - 46 * s - rise);
      ctx.restore();
    }
  }

  _drawFallingSnow(ctx, time) {
    const { width, height } = this.vp;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
    for (const f of this.snowflakes) {
      const sy = ((f.y + time * f.speed) % 1) * height;
      const sx = ((f.x + Math.sin(time * 0.8 + f.drift) * 0.015 + 1) % 1) * width;
      ctx.beginPath();
      ctx.arc(sx, sy, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  render(game, hoveredStationId, time, assets = null) {
    const ctx = this.ctx;

    drawFloorAndWalls(ctx, this.vp, time, assets);

    // Top-down 3/4 painter's order: sort unlocked stations + elf by gy ascending
    const drawables = [];
    for (const st of game.stations) {
      if (!st.unlocked) continue;
      drawables.push({
        depth: st.gy + st.gx * 0.001,
        kind: 'station',
        data: st,
      });
    }
    drawables.push({
      depth: game.elf.gy + game.elf.gx * 0.001 + 0.02,
      kind: 'elf',
      data: game.elf,
    });
    drawables.sort((a, b) => a.depth - b.depth);

    for (const d of drawables) {
      if (d.kind === 'station') {
        drawStation(ctx, d.data, this.vp, time, d.data.id === hoveredStationId, assets);
      } else {
        drawElf(ctx, d.data, this.vp, time, assets);
      }
    }

    this._drawQueueBadges(ctx, game);
    this._drawParticlesAndTexts(ctx, game);
    this._drawFallingSnow(ctx, time);
  }
}
