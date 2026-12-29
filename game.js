(() => {
  'use strict';

  const CONFIG = {
    logicalWidth: 960,
    logicalHeight: 540, // 16:9 fixed aspect ratio
    backgroundColor: '#111827',
  };

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const container = canvas.parentElement;

  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let lastTime = 0;

  function resizeCanvas() {
    if (!container) return;

    const aspect = CONFIG.logicalWidth / CONFIG.logicalHeight;
    const maxWidth = container.clientWidth;
    const maxHeight = container.clientHeight;

    let displayWidth = maxWidth;
    let displayHeight = displayWidth / aspect;

    if (displayHeight > maxHeight) {
      displayHeight = maxHeight;
      displayWidth = displayHeight * aspect;
    }

    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.style.width = `${Math.floor(displayWidth)}px`;
    canvas.style.height = `${Math.floor(displayHeight)}px`;

    canvas.width = Math.round(CONFIG.logicalWidth * dpr);
    canvas.height = Math.round(CONFIG.logicalHeight * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function update(dt) {
    // Game state updates go here
    void dt;
  }

  function render() {
    const { logicalWidth: w, logicalHeight: h, backgroundColor } = CONFIG;

    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, w, h);

    // Subtle border frame
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);

    // Centered placeholder text
    ctx.fillStyle = '#e6edf3';
    ctx.font = '600 28px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Circuit Shuffle', w / 2, h / 2 - 14);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '400 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${w} × ${h} (16:9) — Ready`, w / 2, h / 2 + 18);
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
  resizeCanvas();
  requestAnimationFrame(loop);
})();
