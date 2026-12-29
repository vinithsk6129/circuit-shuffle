(() => {
  'use strict';

  const CONFIG = {
    logicalWidth: 960,
    logicalHeight: 540, // 16:9 fixed aspect ratio
    hudHeight: 72,
    footerHeight: 36,
    sideMargin: 84,
    playfieldPadding: 16,
    cols: 6,
    rows: 4,
  };

  // Direction bitmask: 0 = Up, 1 = Right, 2 = Down, 3 = Left
  const DIRS = [
    { dr: -1, dc: 0, opp: 2 }, // Up
    { dr: 0, dc: 1, opp: 3 },  // Right
    { dr: 1, dc: 0, opp: 0 },  // Down
    { dr: 0, dc: -1, opp: 1 }, // Left
  ];

  // Tile connection masks at rotation = 0
  const TILE_MASKS = {
    straight: [0, 1, 0, 1], // horizontal (Left-Right)
    elbow: [0, 1, 1, 0],    // Right-Down
    tee: [1, 1, 1, 0],      // Up-Right-Down
    cross: [1, 1, 1, 1],    // all 4
    empty: [0, 0, 0, 0],
    hazard: [0, 0, 0, 0],   // inactive later hazard (offline breaker)
  };

  const LAYOUT = {
    hud: { x: 0, y: 0, w: CONFIG.logicalWidth, h: CONFIG.hudHeight },
    playfield: {
      x: CONFIG.sideMargin,
      y: CONFIG.hudHeight + CONFIG.playfieldPadding,
      w: CONFIG.logicalWidth - CONFIG.sideMargin * 2,
      h: CONFIG.logicalHeight - CONFIG.hudHeight - CONFIG.footerHeight - CONFIG.playfieldPadding * 2,
    },
    footer: {
      x: 0,
      y: CONFIG.logicalHeight - CONFIG.footerHeight,
      w: CONFIG.logicalWidth,
      h: CONFIG.footerHeight,
    },
    powerSource: { x: 42, y: 0, radius: 22, row: 1, col: 0 },
    exitNode: { x: CONFIG.logicalWidth - 42, y: 0, radius: 22, row: 2, col: CONFIG.cols - 1 },
  };

  const cellW = LAYOUT.playfield.w / CONFIG.cols;
  const cellH = LAYOUT.playfield.h / CONFIG.rows;
  LAYOUT.powerSource.y = LAYOUT.playfield.y + (LAYOUT.powerSource.row + 0.5) * cellH;
  LAYOUT.exitNode.y = LAYOUT.playfield.y + (LAYOUT.exitNode.row + 0.5) * cellH;

  // Single-screen training layout:
  // Path: (1,0) -> (1,1) -> (1,2) -> (2,2) -> (2,3) -> (2,4) -> (2,5)
  // Inactive hazards placed off-path to foreshadow later levels without blocking training.
  const TRAINING_BLUEPRINT = [
    [
      { type: 'elbow', rot: 1 },
      { type: 'straight', rot: 0 },
      { type: 'hazard', rot: 0, label: 'BREAKER' },
      { type: 'elbow', rot: 2 },
      { type: 'straight', rot: 1 },
      { type: 'elbow', rot: 2 },
    ],
    [
      { type: 'straight', rot: 1, hintTarget: true }, // First interaction: rotate once to connect PWR
      { type: 'straight', rot: 0 },
      { type: 'elbow', rot: 2 }, // Solved: connects Left (1,1) to Down (2,2) -> wait, Down+Left is rot=1
      { type: 'straight', rot: 1 },
      { type: 'tee', rot: 2 },
      { type: 'elbow', rot: 3 },
    ],
    [
      { type: 'elbow', rot: 0 },
      { type: 'hazard', rot: 0, label: 'FUSE' },
      { type: 'elbow', rot: 3 }, // Connects Up (1,2) to Right (2,3)
      { type: 'straight', rot: 0 },
      { type: 'straight', rot: 1 }, // Rotated: click to connect horizontally
      { type: 'straight', rot: 0 },
    ],
    [
      { type: 'straight', rot: 0 },
      { type: 'elbow', rot: 0 },
      { type: 'straight', rot: 0 },
      { type: 'elbow', rot: 3 },
      { type: 'hazard', rot: 0, label: 'ARC' },
      { type: 'elbow', rot: 3 },
    ],
  ];

  // Fix (1,2) rotation so elbow connects Left + Down (rot 1: [0, 0, 1, 1])
  TRAINING_BLUEPRINT[1][2].rot = 1;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const viewportEl = document.querySelector('.viewport');
  const container = canvas.parentElement;
  const retryBtn = document.getElementById('retryBtn');

  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let lastTime = 0;
  let elapsed = 0;

  let tiles = [];
  let powered = false;
  let showHint = true;
  let moveCount = 0;

  const pointer = {
    x: CONFIG.logicalWidth / 2,
    y: CONFIG.logicalHeight / 2,
    inside: false,
    hoverCell: null,
    lastClick: null,
  };

  function getConnections(tile, rotOverride) {
    const base = TILE_MASKS[tile.type] || TILE_MASKS.empty;
    const rot = ((rotOverride !== undefined ? rotOverride : tile.rot) % 4 + 4) % 4;
    return [
      base[(0 - rot + 4) % 4],
      base[(1 - rot + 4) % 4],
      base[(2 - rot + 4) % 4],
      base[(3 - rot + 4) % 4],
    ];
  }

  function initTrainingBoard() {
    tiles = [];
    for (let r = 0; r < CONFIG.rows; r++) {
      const row = [];
      for (let c = 0; c < CONFIG.cols; c++) {
        const bp = TRAINING_BLUEPRINT[r][c];
        row.push({
          row: r,
          col: c,
          type: bp.type,
          rot: bp.rot,
          displayAngle: (bp.rot * Math.PI) / 2,
          powered: false,
          locked: bp.type === 'hazard',
          hintTarget: Boolean(bp.hintTarget),
          label: bp.label || '',
        });
      }
      tiles.push(row);
    }
    showHint = true;
    powered = false;
    moveCount = 0;
    pointer.lastClick = null;
    computePower();
  }

  function computePower() {
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        tiles[r][c].powered = false;
      }
    }
    powered = false;

    const start = tiles[LAYOUT.powerSource.row][LAYOUT.powerSource.col];
    const startConn = getConnections(start);
    // Power enters from the Left (dir 3)
    if (!startConn[3]) return;

    const queue = [start];
    start.powered = true;

    while (queue.length > 0) {
      const curr = queue.shift();
      const conn = getConnections(curr);

      // Check if exit is reached at (exitNode.row, exitNode.col) via Right (dir 1)
      if (
        curr.row === LAYOUT.exitNode.row &&
        curr.col === LAYOUT.exitNode.col &&
        conn[1]
      ) {
        powered = true;
      }

      for (let d = 0; d < 4; d++) {
        if (!conn[d]) continue;
        const nr = curr.row + DIRS[d].dr;
        const nc = curr.col + DIRS[d].dc;
        if (nr < 0 || nr >= CONFIG.rows || nc < 0 || nc >= CONFIG.cols) continue;
        const next = tiles[nr][nc];
        if (next.powered || next.locked) continue;
        const nextConn = getConnections(next);
        if (nextConn[DIRS[d].opp]) {
          next.powered = true;
          queue.push(next);
        }
      }
    }
  }

  function resizeCanvas() {
    if (!viewportEl || !container) return;

    const style = getComputedStyle(viewportEl);
    const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const maxWidth = Math.max(0, viewportEl.clientWidth - padX);
    const maxHeight = Math.max(0, viewportEl.clientHeight - padY);

    const aspect = CONFIG.logicalWidth / CONFIG.logicalHeight;
    let displayWidth = maxWidth;
    let displayHeight = displayWidth / aspect;

    if (displayHeight > maxHeight) {
      displayHeight = maxHeight;
      displayWidth = displayHeight * aspect;
    }

    displayWidth = Math.floor(displayWidth);
    displayHeight = Math.floor(displayHeight);

    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.style.width = `${displayWidth}px`;
    canvas.style.height = `${displayHeight}px`;
    container.style.width = `${displayWidth}px`;
    container.style.height = `${displayHeight}px`;

    canvas.width = Math.round(CONFIG.logicalWidth * dpr);
    canvas.height = Math.round(CONFIG.logicalHeight * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function mapPointerToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? CONFIG.logicalWidth / rect.width : 1;
    const scaleY = rect.height > 0 ? CONFIG.logicalHeight / rect.height : 1;

    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  function getCellAt(lx, ly) {
    const pf = LAYOUT.playfield;
    if (lx < pf.x || lx > pf.x + pf.w || ly < pf.y || ly > pf.y + pf.h) {
      return null;
    }
    const col = Math.floor((lx - pf.x) / cellW);
    const row = Math.floor((ly - pf.y) / cellH);
    if (row < 0 || row >= CONFIG.rows || col < 0 || col >= CONFIG.cols) {
      return null;
    }
    return { row, col };
  }

  function handlePointerMove(event) {
    const pos = mapPointerToLogical(event.clientX, event.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.inside =
      pos.x >= 0 &&
      pos.x <= CONFIG.logicalWidth &&
      pos.y >= 0 &&
      pos.y <= CONFIG.logicalHeight;
    pointer.hoverCell = getCellAt(pos.x, pos.y);
  }

  function handlePointerDown(event) {
    const pos = mapPointerToLogical(event.clientX, event.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.lastClick = { x: Math.round(pos.x), y: Math.round(pos.y) };

    const cell = getCellAt(pos.x, pos.y);
    if (!cell) return;

    const tile = tiles[cell.row][cell.col];
    if (tile.locked || tile.type === 'empty') return;

    tile.rot = (tile.rot + 1) % 4;
    moveCount += 1;

    // Remove the first-interaction hint after the player successfully rotates a tile
    if (showHint && (tile.hintTarget || moveCount > 0)) {
      showHint = false;
    }

    computePower();
  }

  function handlePointerLeave() {
    pointer.inside = false;
    pointer.hoverCell = null;
  }

  function update(dt) {
    elapsed += dt;

    // Smoothly interpolate tile rotation angles
    const speed = 16;
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        const tile = tiles[r][c];
        const targetAngle = (tile.rot * Math.PI) / 2;
        let diff = targetAngle - tile.displayAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        tile.displayAngle += diff * Math.min(1, speed * dt);
      }
    }
  }

  function drawBackground(w, h) {
    // Low-contrast muted PCB background so interactive tiles pop clearly
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 60, w * 0.5, h * 0.5, w * 0.72);
    grad.addColorStop(0, '#0f1c26');
    grad.addColorStop(1, '#070e14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle decorative background PCB traces (very low alpha)
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
    ctx.lineWidth = 2;
    const traces = [
      [[0, 120], [50, 120], [70, 140], [70, 260]],
      [[960, 140], [910, 140], [890, 160], [890, 420]],
      [[20, 440], [60, 440], [80, 460]],
      [[940, 420], [900, 420], [880, 440]],
    ];
    for (const path of traces) {
      ctx.beginPath();
      path.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawNode(node, label, color, active) {
    ctx.save();
    if (active) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
    }
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
    ctx.fillStyle = active ? '#1e293b' : '#0f172a';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, node.x, node.y);
    ctx.restore();
  }

  function drawTile(tile) {
    const pf = LAYOUT.playfield;
    const pad = 6;
    const tx = pf.x + tile.col * cellW + pad;
    const ty = pf.y + tile.row * cellH + pad;
    const tw = cellW - pad * 2;
    const th = cellH - pad * 2;
    const cx = tx + tw / 2;
    const cy = ty + th / 2;
    const isHovered =
      pointer.hoverCell &&
      pointer.hoverCell.row === tile.row &&
      pointer.hoverCell.col === tile.col;

    // Inactive later hazard tile (clearly muted and non-interactive)
    if (tile.locked) {
      ctx.save();
      ctx.fillStyle = '#0c131c';
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.28)';
      ctx.lineWidth = 1.5;
      roundRect(tx, ty, tw, th, 8);
      ctx.fill();
      ctx.stroke();

      // Diagonal hatching for visual separation
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx + 10, ty + th - 10);
      ctx.lineTo(tx + tw - 10, ty + 10);
      ctx.moveTo(tx + 28, ty + th - 10);
      ctx.lineTo(tx + tw - 10, ty + 28);
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.font = '600 9px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tile.label || 'OFFLINE', cx, cy - 6);
      ctx.font = '500 8px system-ui, -apple-system, sans-serif';
      ctx.fillText('(INACTIVE)', cx, cy + 7);
      ctx.restore();
      return;
    }

    // Usable circuit tile (high contrast, elevated)
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;

    ctx.fillStyle = tile.powered ? '#1a2736' : '#16202e';
    roundRect(tx, ty, tw, th, 10);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.lineWidth = isHovered ? 2.5 : 1.5;
    ctx.strokeStyle = tile.powered
      ? 'rgba(245, 158, 11, 0.8)'
      : isHovered
      ? 'rgba(56, 189, 248, 0.9)'
      : 'rgba(148, 163, 184, 0.35)';
    roundRect(tx, ty, tw, th, 10);
    ctx.stroke();

    // Subtle corner rivets on usable tiles
    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    const rOff = 7;
    ctx.fillRect(tx + rOff, ty + rOff, 2, 2);
    ctx.fillRect(tx + tw - rOff - 2, ty + rOff, 2, 2);
    ctx.fillRect(tx + rOff, ty + th - rOff - 2, 2, 2);
    ctx.fillRect(tx + tw - rOff - 2, ty + th - rOff - 2, 2, 2);

    // Draw rotatable circuit trace in local space
    ctx.translate(cx, cy);
    ctx.rotate(tile.displayAngle);

    const baseMask = TILE_MASKS[tile.type];
    const armX = tw / 2 - 4;
    const armY = th / 2 - 4;
    const traceColor = tile.powered ? '#fbbf24' : '#38bdf8';

    if (tile.powered) {
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 12;
    }

    ctx.strokeStyle = traceColor;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (baseMask[0]) { ctx.moveTo(0, 0); ctx.lineTo(0, -armY); }
    if (baseMask[1]) { ctx.moveTo(0, 0); ctx.lineTo(armX, 0); }
    if (baseMask[2]) { ctx.moveTo(0, 0); ctx.lineTo(0, armY); }
    if (baseMask[3]) { ctx.moveTo(0, 0); ctx.lineTo(-armX, 0); }
    ctx.stroke();

    // Bright inner core line for crisp readability
    ctx.shadowBlur = 0;
    ctx.strokeStyle = tile.powered ? '#fef3c7' : '#bae6fd';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Center junction hub
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = tile.powered ? '#f59e0b' : '#0ea5e9';
    ctx.fill();

    ctx.restore();

    // First-interaction hint ring + short label
    if (showHint && tile.hintTarget) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 + pulse * 0.55})`;
      ctx.lineWidth = 3;
      roundRect(tx - 3, ty - 3, tw + 6, th + 6, 12);
      ctx.stroke();

      // Floating pill above tile
      const pillW = 104;
      const pillH = 22;
      const px = cx - pillW / 2;
      const py = ty - pillH - 10 - pulse * 3;
      ctx.fillStyle = '#38bdf8';
      roundRect(px, py, pillW, pillH, 11);
      ctx.fill();

      ctx.fillStyle = '#07111a';
      ctx.font = '700 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Click to rotate', cx, py + pillH / 2 + 0.5);
      ctx.restore();
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function render() {
    const { logicalWidth: w, logicalHeight: h } = CONFIG;
    const { hud, playfield, footer, powerSource, exitNode } = LAYOUT;

    drawBackground(w, h);

    // Reserved HUD bar
    ctx.fillStyle = 'rgba(7, 14, 20, 0.92)';
    ctx.fillRect(hud.x, hud.y, hud.w, hud.h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, hud.h);
    ctx.lineTo(w, hud.h);
    ctx.stroke();

    // Recessed playfield tray (background layer)
    ctx.fillStyle = 'rgba(9, 17, 26, 0.85)';
    roundRect(playfield.x - 4, playfield.y - 4, playfield.w + 8, playfield.h + 8, 12);
    ctx.fill();
    ctx.strokeStyle = powered ? 'rgba(34, 197, 94, 0.55)' : 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Connecting lines from PWR and EXIT nodes to playfield edge
    ctx.save();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 6;
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(powerSource.x + powerSource.radius, powerSource.y);
    ctx.lineTo(playfield.x + 6, powerSource.y);
    ctx.stroke();

    ctx.strokeStyle = powered ? '#22c55e' : 'rgba(34, 197, 94, 0.4)';
    ctx.shadowColor = '#22c55e';
    ctx.shadowBlur = powered ? 14 : 0;
    ctx.beginPath();
    ctx.moveTo(playfield.x + playfield.w - 6, exitNode.y);
    ctx.lineTo(exitNode.x - exitNode.radius, exitNode.y);
    ctx.stroke();
    ctx.restore();

    // Draw all tiles
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        drawTile(tiles[r][c]);
      }
    }

    // Power source & Exit terminals
    drawNode(powerSource, 'PWR', '#fbbf24', true);
    drawNode(exitNode, 'EXIT', powered ? '#4ade80' : '#22c55e', powered);

    // Subtle completion banner when circuit is connected
    if (powered) {
      ctx.save();
      const bw = 320;
      const bh = 38;
      const bx = (w - bw) / 2;
      const by = playfield.y + playfield.h - bh - 12;
      ctx.fillStyle = 'rgba(20, 83, 45, 0.92)';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      roundRect(bx, by, bw, bh, 19);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#dcfce7';
      ctx.font = '700 14px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Power Connected! Click Retry to replay.', w / 2, by + bh / 2 + 0.5);
      ctx.restore();
    }

    // Footer status strip
    ctx.fillStyle = 'rgba(7, 14, 20, 0.92)';
    ctx.fillRect(footer.x, footer.y, footer.w, footer.h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, footer.y);
    ctx.lineTo(w, footer.y);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '400 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const statusLabel = powered ? 'Connected' : 'Training — No time limit';
    ctx.fillText(`${statusLabel}  |  Moves: ${moveCount}`, 20, footer.y + footer.h / 2);

    ctx.textAlign = 'right';
    ctx.fillText(
      pointer.inside
        ? `(${Math.round(pointer.x)}, ${Math.round(pointer.y)})  |  ${w} × ${h}`
        : `${w} × ${h}`,
      w - 20,
      footer.y + footer.h / 2
    );
  }

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min((timestamp - lastTime) / 1000, 0.1);
    lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resizeCanvas);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  if (retryBtn) {
    retryBtn.addEventListener('click', initTrainingBoard);
  }

  window.__circuitShuffle = {
    logicalWidth: CONFIG.logicalWidth,
    logicalHeight: CONFIG.logicalHeight,
    mapPointerToLogical,
    getLayout: () => LAYOUT,
    getState: () => ({ powered, showHint, moveCount }),
  };

  initTrainingBoard();
  resizeCanvas();
  requestAnimationFrame(loop);
})();
