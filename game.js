(() => {
  'use strict';

  const CONFIG = {
    logicalWidth: 960,
    logicalHeight: 540, // 16:9 fixed aspect ratio
    backgroundColor: '#111827',
    hudHeight: 72, // Reserved top strip for instructions + Retry (~13.3% of 540)
    footerHeight: 36, // Reserved bottom strip for status / debug readout
    sideMargin: 80,
    playfieldPadding: 16,
  };

  // Layout regions in logical 960x540 coordinates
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
    powerSource: { x: 40, y: 270, radius: 18 },
    exitNode: { x: CONFIG.logicalWidth - 40, y: 270, radius: 18 },
  };

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const viewportEl = document.querySelector('.viewport');
  const container = canvas.parentElement;
  const retryBtn = document.getElementById('retryBtn');

  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let lastTime = 0;

  // Pointer state in logical 960x540 coordinates
  const pointer = {
    x: CONFIG.logicalWidth / 2,
    y: CONFIG.logicalHeight / 2,
    inside: false,
    lastClick: null,
  };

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

  /**
   * Map client (viewport) pointer coordinates through the canvas bounding
   * rectangle into logical 960x540 canvas coordinates.
   */
  function mapPointerToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? CONFIG.logicalWidth / rect.width : 1;
    const scaleY = rect.height > 0 ? CONFIG.logicalHeight / rect.height : 1;

    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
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
  }

  function handlePointerDown(event) {
    const pos = mapPointerToLogical(event.clientX, event.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.lastClick = { x: Math.round(pos.x), y: Math.round(pos.y) };
  }

  function handlePointerLeave() {
    pointer.inside = false;
  }

  function handleRetry() {
    pointer.lastClick = null;
  }

  function update(dt) {
    void dt;
  }

  function drawCornerMarkers(w, h) {
    const size = 14;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
    ctx.lineWidth = 2;

    // Top-left (0, 0)
    ctx.beginPath();
    ctx.moveTo(2, size);
    ctx.lineTo(2, 2);
    ctx.lineTo(size, 2);
    ctx.stroke();

    // Top-right (960, 0)
    ctx.beginPath();
    ctx.moveTo(w - size, 2);
    ctx.lineTo(w - 2, 2);
    ctx.lineTo(w - 2, size);
    ctx.stroke();

    // Bottom-left (0, 540)
    ctx.beginPath();
    ctx.moveTo(2, h - size);
    ctx.lineTo(2, h - 2);
    ctx.lineTo(size, h - 2);
    ctx.stroke();

    // Bottom-right (960, 540)
    ctx.beginPath();
    ctx.moveTo(w - size, h - 2);
    ctx.lineTo(w - 2, h - 2);
    ctx.lineTo(w - 2, h - size);
    ctx.stroke();
  }

  function drawNode(node, label, color) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, node.x, node.y);
    ctx.restore();
  }

  function render() {
    const { logicalWidth: w, logicalHeight: h, backgroundColor } = CONFIG;
    const { hud, playfield, footer, powerSource, exitNode } = LAYOUT;

    // Base background
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, w, h);

    // Reserved HUD bar background (instructions + Retry sit over this)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(hud.x, hud.y, hud.w, hud.h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, hud.h);
    ctx.lineTo(w, hud.h);
    ctx.stroke();

    // Playfield frame (reserved area for rotatable circuit tile grid)
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(playfield.x, playfield.y, playfield.w, playfield.h);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(playfield.x, playfield.y, playfield.w, playfield.h);

    // Subtle placeholder grid guides inside the playfield
    const cols = 6;
    const rows = 4;
    const cellW = playfield.w / cols;
    const cellH = playfield.h / rows;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let c = 1; c < cols; c++) {
      const gx = playfield.x + c * cellW;
      ctx.beginPath();
      ctx.moveTo(gx, playfield.y);
      ctx.lineTo(gx, playfield.y + playfield.h);
      ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      const gy = playfield.y + r * cellH;
      ctx.beginPath();
      ctx.moveTo(playfield.x, gy);
      ctx.lineTo(playfield.x + playfield.w, gy);
      ctx.stroke();
    }

    // Power source & Exit markers
    drawNode(powerSource, 'PWR', '#f59e0b');
    drawNode(exitNode, 'EXIT', '#22c55e');

    // Connecting stub lines from PWR/EXIT to playfield edge
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(powerSource.x + powerSource.radius, powerSource.y);
    ctx.lineTo(playfield.x, powerSource.y);
    ctx.stroke();

    ctx.strokeStyle = '#22c55e';
    ctx.beginPath();
    ctx.moveTo(playfield.x + playfield.w, exitNode.y);
    ctx.lineTo(exitNode.x - exitNode.radius, exitNode.y);
    ctx.stroke();

    // Footer status / pointer coordinate readout
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(footer.x, footer.y, footer.w, footer.h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, footer.y);
    ctx.lineTo(w, footer.y);
    ctx.stroke();

    const coordText = pointer.inside
      ? `Pointer: (${Math.round(pointer.x)}, ${Math.round(pointer.y)})`
      : 'Pointer: (outside)';
    const clickText = pointer.lastClick
      ? `  |  Last click: (${pointer.lastClick.x}, ${pointer.lastClick.y})`
      : '';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '400 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${coordText}${clickText}`, 20, footer.y + footer.h / 2);

    ctx.textAlign = 'right';
    ctx.fillText(`Logical: ${w} × ${h} (16:9)`, w - 20, footer.y + footer.h / 2);

    // Subtle pointer crosshair
    if (pointer.inside) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawCornerMarkers(w, h);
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
    retryBtn.addEventListener('click', handleRetry);
  }

  // Expose minimal debug helper for corner-mapping verification
  window.__circuitShuffle = {
    logicalWidth: CONFIG.logicalWidth,
    logicalHeight: CONFIG.logicalHeight,
    mapPointerToLogical,
    getLayout: () => LAYOUT,
  };

  resizeCanvas();
  requestAnimationFrame(loop);
})();
