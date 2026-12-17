import { GRID_COLS, GRID_ROWS } from './config.js';

export function computeViewport(width, height) {
  const padX = Math.max(20, width * 0.025);
  const padTop = 68;
  const padBottom = 72;
  const usableW = Math.max(320, width - padX * 2);
  const usableH = Math.max(240, height - padTop - padBottom);

  const aspect = 0.86;
  const tileW = Math.min(usableW / GRID_COLS, usableH / (GRID_ROWS * aspect));
  const tileH = tileW * aspect;

  const originX = (width - tileW * GRID_COLS) / 2;
  const originY = padTop + (usableH - tileH * GRID_ROWS) / 2;

  return {
    width,
    height,
    scale: tileW / 86,
    tileW,
    tileH,
    originX,
    originY,
  };
}

export function gridToScreen(gx, gy, vp) {
  return {
    x: vp.originX + gx * vp.tileW,
    y: vp.originY + gy * vp.tileH,
  };
}

export function screenToGrid(sx, sy, vp) {
  const exactX = (sx - vp.originX) / vp.tileW;
  const exactY = (sy - vp.originY) / vp.tileH;
  return {
    gx: Math.floor(exactX),
    gy: Math.floor(exactY),
    exactX,
    exactY,
  };
}

export function tileKey(gx, gy) {
  return `${gx},${gy}`;
}

export function isInsideGrid(gx, gy) {
  return gx >= 0 && gx < GRID_COLS && gy >= 0 && gy < GRID_ROWS;
}

/**
 * 8-directional A* pathfinding with corner-cutting prevention.
 */
export function findPath(startTile, goalTile, blockedSet) {
  const sx = Math.round(startTile.gx);
  const sy = Math.round(startTile.gy);
  const tx = Math.round(goalTile.gx);
  const ty = Math.round(goalTile.gy);

  if (sx === tx && sy === ty) {
    return [{ gx: tx, gy: ty }];
  }

  const startKey = tileKey(sx, sy);
  const goalKey = tileKey(tx, ty);

  const isWalkable = (x, y, allowStartOrGoal = false) => {
    if (!isInsideGrid(x, y)) return false;
    const k = tileKey(x, y);
    if (allowStartOrGoal && (k === startKey || k === goalKey)) return true;
    return !blockedSet.has(k);
  };

  if (!isWalkable(tx, ty, true)) {
    return [];
  }

  const dirs = [
    { dx: 1, dy: 0, cost: 1 },
    { dx: -1, dy: 0, cost: 1 },
    { dx: 0, dy: 1, cost: 1 },
    { dx: 0, dy: -1, cost: 1 },
    { dx: 1, dy: 1, cost: Math.SQRT2 },
    { dx: 1, dy: -1, cost: Math.SQRT2 },
    { dx: -1, dy: 1, cost: Math.SQRT2 },
    { dx: -1, dy: -1, cost: Math.SQRT2 },
  ];

  const open = [{ x: sx, y: sy, g: 0, f: Math.hypot(tx - sx, ty - sy) }];
  const gScore = new Map([[startKey, 0]]);
  const cameFrom = new Map();
  const closed = new Set();

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const current = open.splice(bestIdx, 1)[0];
    const cKey = tileKey(current.x, current.y);

    if (cKey === goalKey) {
      const path = [];
      let cur = goalKey;
      while (cur && cur !== startKey) {
        const [px, py] = cur.split(',').map(Number);
        path.push({ gx: px, gy: py });
        cur = cameFrom.get(cur);
      }
      path.reverse();
      return path;
    }

    closed.add(cKey);

    for (const d of dirs) {
      const nx = current.x + d.dx;
      const ny = current.y + d.dy;
      const nKey = tileKey(nx, ny);
      if (closed.has(nKey)) continue;
      if (!isWalkable(nx, ny, true)) continue;

      if (d.dx !== 0 && d.dy !== 0) {
        if (!isWalkable(current.x + d.dx, current.y, false) || !isWalkable(current.x, current.y + d.dy, false)) {
          continue;
        }
      }

      const tentativeG = current.g + d.cost;
      const prevG = gScore.get(nKey);
      if (prevG === undefined || tentativeG < prevG) {
        cameFrom.set(nKey, cKey);
        gScore.set(nKey, tentativeG);
        const h = Math.hypot(tx - nx, ty - ny);
        const existing = open.find((n) => n.x === nx && n.y === ny);
        if (existing) {
          existing.g = tentativeG;
          existing.f = tentativeG + h;
        } else {
          open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + h });
        }
      }
    }
  }

  return [];
}

/**
 * Hit-test stations in reverse top-down painter's order (frontmost gy first).
 */
export function hitTestStation(sx, sy, stations, vp) {
  const sorted = [...stations].sort((a, b) => b.gy - a.gy || b.gx - a.gx);
  const baseHalfW = vp.tileW * 0.54;
  const topOffset = vp.tileH * 0.68;
  const bottomOffset = vp.tileH * 0.45;

  for (const st of sorted) {
    const center = gridToScreen(st.gx + 0.5, st.gy + 0.5, vp);
    const halfW = st.type === 'sleigh' ? vp.tileW * 0.9 : baseHalfW;
    if (
      sx >= center.x - halfW &&
      sx <= center.x + halfW &&
      sy >= center.y - topOffset &&
      sy <= center.y + bottomOffset
    ) {
      return st;
    }
  }
  return null;
}
