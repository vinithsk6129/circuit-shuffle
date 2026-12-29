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

  // Direction bit flags (4 connector bits per tile: Up, Right, Down, Left)
  const BIT_UP = 1 << 0;    // 0b0001
  const BIT_RIGHT = 1 << 1; // 0b0010
  const BIT_DOWN = 1 << 2;  // 0b0100
  const BIT_LEFT = 1 << 3;  // 0b1000

  const DIRS = [
    { bit: BIT_UP, dr: -1, dc: 0, opp: BIT_DOWN },
    { bit: BIT_RIGHT, dr: 0, dc: 1, opp: BIT_LEFT },
    { bit: BIT_DOWN, dr: 1, dc: 0, opp: BIT_UP },
    { bit: BIT_LEFT, dr: 0, dc: -1, opp: BIT_RIGHT },
  ];

  // Tile 4-bit connector masks at rotation = 0
  const TILE_BITS = {
    straight: BIT_RIGHT | BIT_LEFT,                // 0b1010 (horizontal)
    elbow: BIT_RIGHT | BIT_DOWN,                   // 0b0110 (Right-Down)
    tee: BIT_UP | BIT_RIGHT | BIT_DOWN,            // 0b0111 (Up-Right-Down)
    cross: BIT_UP | BIT_RIGHT | BIT_DOWN | BIT_LEFT, // 0b1111 (all 4)
    empty: 0,
    hazard: 0,
  };

  function rotateBitsCW(bits, steps) {
    const s = ((steps % 4) + 4) % 4;
    return ((bits << s) | (bits >> (4 - s))) & 0x0f;
  }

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
  };

  const cellW = LAYOUT.playfield.w / CONFIG.cols;
  const cellH = LAYOUT.playfield.h / CONFIG.rows;

  // Interactive terminal objects with position, shape, state, and reset values
  const powerSource = {
    id: 'power-source',
    position: {
      row: 1,
      col: 0,
      x: 42,
      y: LAYOUT.playfield.y + 1.5 * cellH,
    },
    shape: { kind: 'circle', radius: 22 },
    state: 'idle',
    reset: { state: 'idle' },
  };

  const exitNode = {
    id: 'exit-node',
    position: {
      row: 2,
      col: CONFIG.cols - 1,
      x: CONFIG.logicalWidth - 42,
      y: LAYOUT.playfield.y + 2.5 * cellH,
    },
    shape: { kind: 'circle', radius: 22 },
    state: 'idle',
    reset: { state: 'idle' },
  };

  // Separate level configurations (Level 1 preserves original training setup)
  const LEVELS = [
    {
      id: 1,
      name: 'Level 1 — Training',
      timeLimit: null, // No time pressure
      goalPathTiles: 7,
      parMoves: 2,
      powerRow: 1,
      exitRow: 2,
      movingBlockers: [],
      blueprint: [
        [
          { type: 'elbow', rot: 1 },
          { type: 'straight', rot: 0 },
          { type: 'hazard', rot: 0, label: 'BREAKER' },
          { type: 'elbow', rot: 2 },
          { type: 'straight', rot: 1 },
          { type: 'elbow', rot: 2 },
        ],
        [
          { type: 'straight', rot: 1, hintTarget: true },
          { type: 'straight', rot: 0 },
          { type: 'elbow', rot: 1 },
          { type: 'straight', rot: 1 },
          { type: 'tee', rot: 2 },
          { type: 'elbow', rot: 3 },
        ],
        [
          { type: 'elbow', rot: 0 },
          { type: 'hazard', rot: 0, label: 'FUSE' },
          { type: 'elbow', rot: 3 },
          { type: 'straight', rot: 0 },
          { type: 'straight', rot: 1 },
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
      ],
    },
    {
      id: 2,
      name: 'Level 2 — Live Surge',
      timeLimit: 45, // Tighter timing (countdown seconds)
      goalPathTiles: 8,
      parMoves: 4,
      powerRow: 0,
      exitRow: 3,
      movingBlockers: [
        // Oscillating breaker sweeping column 3 across rows 1..2 (slow enough for one clean action)
        { id: 'blocker-1', col: 3, minRow: 1, maxRow: 2, speed: 0.55, phase: 0 },
      ],
      blueprint: [
        [
          { type: 'straight', rot: 1 }, // Rotate CW -> horizontal
          { type: 'elbow', rot: 0 },    // Rotate CW -> Left+Down (rot 1)
          { type: 'hazard', rot: 0, label: 'ARC' },
          { type: 'straight', rot: 0 },
          { type: 'elbow', rot: 2 },
          { type: 'hazard', rot: 0, label: 'BREAKER' },
        ],
        [
          { type: 'elbow', rot: 0 },
          { type: 'elbow', rot: 3 },    // Up+Right (solved)
          { type: 'straight', rot: 1 }, // Rotate CW -> horizontal
          { type: 'elbow', rot: 1 },    // Left+Down (solved)
          { type: 'straight', rot: 0 },
          { type: 'elbow', rot: 2 },
        ],
        [
          { type: 'hazard', rot: 0, label: 'FUSE' },
          { type: 'straight', rot: 0 },
          { type: 'elbow', rot: 0 },
          { type: 'elbow', rot: 3 },    // Up+Right (solved)
          { type: 'elbow', rot: 1 },    // Left+Down (solved)
          { type: 'straight', rot: 0 },
        ],
        [
          { type: 'straight', rot: 0 },
          { type: 'elbow', rot: 2 },
          { type: 'straight', rot: 0 },
          { type: 'hazard', rot: 0, label: 'ARC' },
          { type: 'elbow', rot: 2 },    // Rotate CW -> Up+Right (rot 3)
          { type: 'straight', rot: 0 }, // Horizontal to EXIT (solved)
        ],
      ],
    },
  ];

  const TRAINING_BLUEPRINT = LEVELS[0].blueprint;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const viewportEl = document.querySelector('.viewport');
  const container = canvas.parentElement;
  const retryBtn = document.getElementById('retryBtn');
  const nextBtn = document.getElementById('nextBtn');
  const playAgainBtn = document.getElementById('playAgainBtn');
  const muteBtn = document.getElementById('muteBtn');

  let audioCtx = null;
  let isMuted = false;

  function ensureAudio() {
    if (isMuted) return null;
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playCue(kind) {
    if (isMuted) return;
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;

    if (kind === 'rotate') {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.06);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (kind === 'warn') {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.linearRampToValueAtTime(140, now + 0.12);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (kind === 'win') {
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const t = now + i * 0.09;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.1, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t);
        osc.stop(t + 0.23);
      });
    }
  }

  function toggleMute() {
    isMuted = !isMuted;
    if (muteBtn) {
      muteBtn.textContent = isMuted ? 'Sound: Off' : 'Sound: On';
      muteBtn.setAttribute('aria-pressed', String(isMuted));
    }
  }

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let lastTime = 0;
  let elapsed = 0;

  let currentLevelIndex = 0;
  let tiles = [];
  let activeBlockers = [];
  let selectedCell = null;
  let circuitComplete = false;
  let levelFailed = false;
  let failureReason = '';
  let hasCredited = false;
  let completionCount = 0;
  let showHint = true;
  let moveCount = 0;
  let poweredCount = 0;
  let elapsedRun = 0;
  let timeRemaining = null;
  let frozenTime = null;
  let score = 0;
  let needsPowerUpdate = false;
  const heldKeys = new Set();

  const pointer = {
    x: CONFIG.logicalWidth / 2,
    y: CONFIG.logicalHeight / 2,
    inside: false,
    hoverCell: null,
    lastClick: null,
  };

  function createTile(row, col, bp) {
    const pad = 6;
    const width = cellW - pad * 2;
    const height = cellH - pad * 2;
    const x = LAYOUT.playfield.x + col * cellW + pad;
    const y = LAYOUT.playfield.y + row * cellH + pad;
    const locked = bp.type === 'hazard';
    const initialState = locked ? 'inactive' : 'idle';

    return {
      id: `tile-${row}-${col}`,
      position: { row, col, x, y, cx: x + width / 2, cy: y + height / 2 },
      shape: {
        kind: 'rounded-rect',
        width,
        height,
        radius: 10,
        type: bp.type,
        baseBits: TILE_BITS[bp.type] || 0,
      },
      bits: rotateBitsCW(TILE_BITS[bp.type] || 0, bp.rot),
      state: initialState, // 'idle' | 'selected' | 'completed' | 'inactive'
      rot: bp.rot,
      displayAngle: (bp.rot * Math.PI) / 2,
      shakeTimer: 0,
      powered: false,
      locked,
      hintTarget: Boolean(bp.hintTarget),
      label: bp.label || '',
      reset: {
        rot: bp.rot,
        bits: rotateBitsCW(TILE_BITS[bp.type] || 0, bp.rot),
        state: initialState,
        powered: false,
        hintTarget: Boolean(bp.hintTarget),
      },
    };
  }

  function getConnections(tile) {
    return tile.bits;
  }

  function updateTerminalPositions(level) {
    powerSource.position.row = level.powerRow;
    powerSource.position.y = LAYOUT.playfield.y + (level.powerRow + 0.5) * cellH;
    exitNode.position.row = level.exitRow;
    exitNode.position.y = LAYOUT.playfield.y + (level.exitRow + 0.5) * cellH;
  }

  function loadLevel(index) {
    currentLevelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    const level = LEVELS[currentLevelIndex];
    updateTerminalPositions(level);

    tiles = [];
    for (let r = 0; r < CONFIG.rows; r++) {
      const row = [];
      for (let c = 0; c < CONFIG.cols; c++) {
        row.push(createTile(r, c, level.blueprint[r][c]));
      }
      tiles.push(row);
    }

    activeBlockers = level.movingBlockers.map((b) => ({
      ...b,
      currentRow: b.minRow,
      t: b.phase,
    }));

    resetBoard();
  }

  function initTrainingBoard() {
    loadLevel(0);
  }

  function resetBoard() {
    const level = LEVELS[currentLevelIndex];
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        const tile = tiles[r][c];
        tile.rot = tile.reset.rot;
        tile.bits = tile.reset.bits;
        tile.displayAngle = (tile.reset.rot * Math.PI) / 2;
        tile.state = tile.reset.state;
        tile.powered = tile.reset.powered;
        tile.hintTarget = tile.reset.hintTarget;
      }
    }
    for (const b of activeBlockers) {
      b.t = b.phase;
      b.currentRow = b.minRow;
    }
    powerSource.state = powerSource.reset.state;
    exitNode.state = exitNode.reset.state;
    selectedCell = null;
    circuitComplete = false;
    levelFailed = false;
    failureReason = '';
    hasCredited = false;
    showHint = currentLevelIndex === 0;
    moveCount = 0;
    poweredCount = 0;
    elapsedRun = 0;
    timeRemaining = level.timeLimit;
    frozenTime = null;
    score = 0;
    pointer.lastClick = null;
    needsPowerUpdate = false;
    heldKeys.clear();
    if (nextBtn) nextBtn.hidden = true;
    if (playAgainBtn) playAgainBtn.hidden = true;
    computePower();
  }

  function syncObjectStates() {
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        const tile = tiles[r][c];
        if (tile.locked) {
          tile.state = 'inactive';
        } else if (circuitComplete && tile.powered) {
          tile.state = 'completed';
        } else if (
          selectedCell &&
          selectedCell.row === r &&
          selectedCell.col === c
        ) {
          tile.state = 'selected';
        } else {
          tile.state = 'idle';
        }
      }
    }
    powerSource.state = circuitComplete ? 'completed' : 'idle';
    exitNode.state = circuitComplete ? 'completed' : 'idle';
  }

  function computePower() {
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        tiles[r][c].powered = false;
      }
    }
    circuitComplete = false;

    const start = tiles[powerSource.position.row][powerSource.position.col];
    const startBits = getConnections(start);
    if (!(startBits & BIT_LEFT)) {
      if (circuitComplete && !hasCredited) {
      hasCredited = true;
      completionCount += 1;
      const level = LEVELS[currentLevelIndex];
      frozenTime = level.timeLimit !== null ? timeRemaining : elapsedRun;
      score = Math.max(100, 300 - Math.max(0, moveCount - level.parMoves) * 25);
      playCue('win');
      if (nextBtn && currentLevelIndex < LEVELS.length - 1) {
        nextBtn.hidden = false;
      }
      if (playAgainBtn && currentLevelIndex === LEVELS.length - 1) {
        playAgainBtn.hidden = false;
      }
    }

    poweredCount = 0;
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        if (tiles[r][c].powered) poweredCount += 1;
      }
    }

    syncObjectStates();
      return;
    }

    const queue = [start];
    start.powered = true;

    while (queue.length > 0) {
      const curr = queue.shift();
      const currBits = getConnections(curr);

      if (
        curr.position.row === exitNode.position.row &&
        curr.position.col === exitNode.position.col &&
        (currBits & BIT_RIGHT)
      ) {
        circuitComplete = true;
      }

      for (const dir of DIRS) {
        if (!(currBits & dir.bit)) continue;
        const nr = curr.position.row + dir.dr;
        const nc = curr.position.col + dir.dc;
        if (nr < 0 || nr >= CONFIG.rows || nc < 0 || nc >= CONFIG.cols) continue;
        const next = tiles[nr][nc];
        if (next.powered || next.locked || isBlockedByMover(nr, nc)) continue;
        if (getConnections(next) & dir.opp) {
          next.powered = true;
          queue.push(next);
        }
      }
    }

    if (circuitComplete && !hasCredited) {
      hasCredited = true;
      completionCount += 1;
      const level = LEVELS[currentLevelIndex];
      frozenTime = level.timeLimit !== null ? timeRemaining : elapsedRun;
      score = Math.max(100, 300 - Math.max(0, moveCount - level.parMoves) * 25);
      playCue('win');
      if (nextBtn && currentLevelIndex < LEVELS.length - 1) {
        nextBtn.hidden = false;
      }
      if (playAgainBtn && currentLevelIndex === LEVELS.length - 1) {
        playAgainBtn.hidden = false;
      }
    }

    poweredCount = 0;
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        if (tiles[r][c].powered) poweredCount += 1;
      }
    }

    syncObjectStates();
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

  // Shared game actions used by both pointer and keyboard input
  function selectCell(row, col) {
    if (row < 0 || row >= CONFIG.rows || col < 0 || col >= CONFIG.cols) return;
    selectedCell = { row, col };
    if (circuitComplete && !hasCredited) {
      hasCredited = true;
      completionCount += 1;
      const level = LEVELS[currentLevelIndex];
      frozenTime = level.timeLimit !== null ? timeRemaining : elapsedRun;
      score = Math.max(100, 300 - Math.max(0, moveCount - level.parMoves) * 25);
      playCue('win');
      if (nextBtn && currentLevelIndex < LEVELS.length - 1) {
        nextBtn.hidden = false;
      }
      if (playAgainBtn && currentLevelIndex === LEVELS.length - 1) {
        playAgainBtn.hidden = false;
      }
    }

    poweredCount = 0;
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        if (tiles[r][c].powered) poweredCount += 1;
      }
    }

    syncObjectStates();
  }

  function moveSelection(dr, dc) {
    if (!selectedCell) {
      selectCell(powerSource.position.row, powerSource.position.col);
      return;
    }
    const nr = (selectedCell.row + dr + CONFIG.rows) % CONFIG.rows;
    const nc = (selectedCell.col + dc + CONFIG.cols) % CONFIG.cols;
    selectCell(nr, nc);
  }

  function rotateCell(row, col) {
    if (row < 0 || row >= CONFIG.rows || col < 0 || col >= CONFIG.cols) return false;
    const tile = tiles[row][col];
    if (tile.locked || tile.shape.type === 'empty') {
      // Distinct invalid-action cue (visual shake + red flash); collision shape stays aligned
      if (tile.locked) {
        tile.shakeTimer = prefersReducedMotion ? 0 : 0.25;
        playCue('warn');
      }
      return false;
    }

    selectedCell = { row, col };
    tile.rot = (tile.rot + 1) % 4;
    tile.bits = rotateBitsCW(tile.shape.baseBits, tile.rot);
    moveCount += 1;
    playCue('rotate');

    if (showHint && (tile.hintTarget || moveCount > 0)) {
      showHint = false;
    }

    needsPowerUpdate = true;
    return true;
  }

  function handlePointerDown(event) {
    const pos = mapPointerToLogical(event.clientX, event.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.lastClick = { x: Math.round(pos.x), y: Math.round(pos.y) };

    const cell = getCellAt(pos.x, pos.y);
    if (!cell) {
      selectedCell = null;
      if (circuitComplete && !hasCredited) {
      hasCredited = true;
      completionCount += 1;
      const level = LEVELS[currentLevelIndex];
      frozenTime = level.timeLimit !== null ? timeRemaining : elapsedRun;
      score = Math.max(100, 300 - Math.max(0, moveCount - level.parMoves) * 25);
      playCue('win');
      if (nextBtn && currentLevelIndex < LEVELS.length - 1) {
        nextBtn.hidden = false;
      }
      if (playAgainBtn && currentLevelIndex === LEVELS.length - 1) {
        playAgainBtn.hidden = false;
      }
    }

    poweredCount = 0;
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        if (tiles[r][c].powered) poweredCount += 1;
      }
    }

    syncObjectStates();
      return;
    }

    rotateCell(cell.row, cell.col);
  }

  function handleKeyDown(event) {
    const key = event.key.toLowerCase();
    if (event.repeat) return;

    heldKeys.add(key);

    if (key === 'arrowup' || key === 'w') {
      event.preventDefault();
      moveSelection(-1, 0);
    } else if (key === 'arrowdown' || key === 's') {
      event.preventDefault();
      moveSelection(1, 0);
    } else if (key === 'arrowleft' || key === 'a') {
      event.preventDefault();
      moveSelection(0, -1);
    } else if (key === 'arrowright' || key === 'd') {
      event.preventDefault();
      moveSelection(0, 1);
    } else if (key === ' ' || key === 'enter') {
      event.preventDefault();
      if (!selectedCell) {
        selectCell(powerSource.position.row, powerSource.position.col);
      }
      rotateCell(selectedCell.row, selectedCell.col);
    } else if (key === 'r') {
      event.preventDefault();
      resetBoard();
    } else if (key === 'h') {
      event.preventDefault();
      showHint = true;
    } else if (key === 'm') {
      event.preventDefault();
      toggleMute();
    }
  }

  function handleKeyUp(event) {
    heldKeys.delete(event.key.toLowerCase());
  }

  function handleBlur() {
    heldKeys.clear();
  }

  function handlePointerLeave() {
    pointer.inside = false;
    pointer.hoverCell = null;
  }

  function isBlockedByMover(row, col) {
    return activeBlockers.some((b) => b.col === col && Math.round(b.currentRow) === row);
  }

  function update(dt) {
    elapsed += dt;
    if (!circuitComplete && !levelFailed) {
      elapsedRun += dt;

      // Update Level 2+ moving blockers
      for (const b of activeBlockers) {
        b.t += dt * b.speed;
        const wave = 0.5 + 0.5 * Math.sin(b.t * Math.PI);
        const prevRow = Math.round(b.currentRow);
        b.currentRow = b.minRow + wave * (b.maxRow - b.minRow);
        if (Math.round(b.currentRow) !== prevRow) {
          needsPowerUpdate = true;
        }
      }

      // Countdown timer when level has a timeLimit
      if (timeRemaining !== null) {
        timeRemaining = Math.max(0, timeRemaining - dt);
        if (timeRemaining === 0) {
          levelFailed = true;
          failureReason = 'Time expired before power reached EXIT.';
          heldKeys.clear();
          if (playAgainBtn) playAgainBtn.hidden = false;
        }
      }
    }

    // Level 1 mechanic: run reciprocal-edge flood fill inside update() when state changes
    if (needsPowerUpdate) {
      needsPowerUpdate = false;
      computePower();
    }

    const speed = 16;
    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        const tile = tiles[r][c];
        if (tile.shakeTimer > 0) {
          tile.shakeTimer = Math.max(0, tile.shakeTimer - dt);
        }
        const targetAngle = (tile.rot * Math.PI) / 2;
        if (prefersReducedMotion) {
          tile.displayAngle = targetAngle;
        } else {
          let diff = targetAngle - tile.displayAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          tile.displayAngle += diff * Math.min(1, speed * dt);
        }
      }
    }
  }

  function drawBackground(w, h) {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 60, w * 0.5, h * 0.5, w * 0.72);
    grad.addColorStop(0, '#f8fbff');
    grad.addColorStop(1, '#dbeafe');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.1)';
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

  function drawNode(node, label, idleColor, completedColor) {
    const isCompleted = node.state === 'completed';
    const color = isCompleted ? completedColor : idleColor;

    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = isCompleted ? 22 : 8;
    ctx.beginPath();
    ctx.arc(node.position.x, node.position.y, node.shape.radius, 0, Math.PI * 2);
    ctx.fillStyle = isCompleted ? '#14532d' : '#0f172a';
    ctx.fill();
    ctx.lineWidth = isCompleted ? 4 : 3;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = isCompleted ? '#f0fdf4' : color;
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, node.position.x, node.position.y);
    ctx.restore();
  }

  function drawTile(tile) {
    const { x: tx, y: ty, cx, cy, row, col } = tile.position;
    const { width: tw, height: th, radius: tr, baseBits } = tile.shape;
    const isHovered =
      pointer.hoverCell &&
      pointer.hoverCell.row === row &&
      pointer.hoverCell.col === col;

    // Inactive hazard tile (with visual-only invalid-action shake cue)
    if (tile.state === 'inactive') {
      const shakeOffset =
        tile.shakeTimer > 0 && !prefersReducedMotion
          ? Math.sin(tile.shakeTimer * 50) * 4 * (tile.shakeTimer / 0.25)
          : 0;
      ctx.save();
      ctx.translate(shakeOffset, 0);
      ctx.fillStyle = tile.shakeTimer > 0 ? 'rgba(239, 68, 68, 0.14)' : '#0c131c';
      ctx.strokeStyle = tile.shakeTimer > 0 ? '#ef4444' : 'rgba(100, 116, 139, 0.28)';
      ctx.lineWidth = tile.shakeTimer > 0 ? 2 : 1.5;
      roundRect(tx, ty, tw, th, tr);
      ctx.fill();
      ctx.stroke();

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

    // Distinct styling for idle, selected, and completed states
    const isSelected = tile.state === 'selected';
    const isCompleted = tile.state === 'completed';

    ctx.save();
    ctx.shadowColor = isCompleted
      ? 'rgba(34, 197, 94, 0.35)'
      : isSelected
      ? 'rgba(56, 189, 248, 0.45)'
      : 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = isCompleted || isSelected ? 14 : 8;
    ctx.shadowOffsetY = isSelected ? 1 : 3;

    ctx.fillStyle = isCompleted
      ? '#dcfce7'
      : isSelected
      ? '#dbeafe'
      : tile.powered
      ? '#fef3c7'
      : '#ffffff';
    roundRect(tx, ty, tw, th, tr);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.lineWidth = isSelected || isCompleted ? 2.5 : isHovered ? 2 : 1.5;
    ctx.strokeStyle = isCompleted
      ? '#16a34a'
      : isSelected
      ? '#1d4ed8'
      : tile.powered
      ? '#d97706'
      : isHovered
      ? '#2563eb'
      : '#93c5fd';
    roundRect(tx, ty, tw, th, tr);
    ctx.stroke();

    // Subtle corner rivets
    ctx.fillStyle = isSelected ? 'rgba(224, 242, 254, 0.5)' : 'rgba(148, 163, 184, 0.25)';
    const rOff = 7;
    ctx.fillRect(tx + rOff, ty + rOff, 2, 2);
    ctx.fillRect(tx + tw - rOff - 2, ty + rOff, 2, 2);
    ctx.fillRect(tx + rOff, ty + th - rOff - 2, 2, 2);
    ctx.fillRect(tx + tw - rOff - 2, ty + th - rOff - 2, 2, 2);

    // Rotatable circuit trace
    ctx.translate(cx, cy);
    ctx.rotate(tile.displayAngle);

    const armX = tw / 2 - 4;
    const armY = th / 2 - 4;
    const traceColor = isCompleted
      ? '#16a34a'
      : tile.powered
      ? '#d97706'
      : isSelected
      ? '#1d4ed8'
      : '#2563eb';

    if (tile.powered || isCompleted) {
      ctx.shadowColor = isCompleted ? '#22c55e' : '#f59e0b';
      ctx.shadowBlur = 10;
    }

    ctx.strokeStyle = traceColor;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (baseBits & BIT_UP) { ctx.moveTo(0, 0); ctx.lineTo(0, -armY); }
    if (baseBits & BIT_RIGHT) { ctx.moveTo(0, 0); ctx.lineTo(armX, 0); }
    if (baseBits & BIT_DOWN) { ctx.moveTo(0, 0); ctx.lineTo(0, armY); }
    if (baseBits & BIT_LEFT) { ctx.moveTo(0, 0); ctx.lineTo(-armX, 0); }
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = isCompleted ? '#dcfce7' : tile.powered ? '#fef3c7' : '#e0f2fe';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = isCompleted ? '#16a34a' : tile.powered ? '#d97706' : '#1d4ed8';
    ctx.fill();

    ctx.restore();

    // First-interaction hint
    if (showHint && tile.hintTarget) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 + pulse * 0.55})`;
      ctx.lineWidth = 3;
      roundRect(tx - 3, ty - 3, tw + 6, th + 6, 12);
      ctx.stroke();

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
    const { hud, playfield, footer } = LAYOUT;

    drawBackground(w, h);

    // Reserved HUD bar
    ctx.fillStyle = 'rgba(239, 246, 255, 0.96)';
    ctx.fillRect(hud.x, hud.y, hud.w, hud.h);
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, hud.h);
    ctx.lineTo(w, hud.h);
    ctx.stroke();

    // Recessed playfield tray (with clear success outline on completion)
    ctx.fillStyle = 'rgba(219, 234, 254, 0.65)';
    roundRect(playfield.x - 4, playfield.y - 4, playfield.w + 8, playfield.h + 8, 12);
    ctx.fill();
    if (circuitComplete) {
      const pulse = prefersReducedMotion ? 1 : 0.7 + 0.3 * Math.sin(elapsed * 6);
      ctx.strokeStyle = `rgba(22, 163, 74, ${pulse})`;
      ctx.lineWidth = 3.5;
    } else {
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 2;
    }
    ctx.stroke();

    // Connecting lines from PWR and EXIT nodes
    ctx.save();
    ctx.strokeStyle = circuitComplete ? '#4ade80' : '#f59e0b';
    ctx.lineWidth = 6;
    ctx.shadowColor = circuitComplete ? '#22c55e' : '#f59e0b';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(powerSource.position.x + powerSource.shape.radius, powerSource.position.y);
    ctx.lineTo(playfield.x + 6, powerSource.position.y);
    ctx.stroke();

    ctx.strokeStyle = circuitComplete ? '#4ade80' : 'rgba(34, 197, 94, 0.4)';
    ctx.shadowColor = '#22c55e';
    ctx.shadowBlur = circuitComplete ? 14 : 0;
    ctx.beginPath();
    ctx.moveTo(playfield.x + playfield.w - 6, exitNode.position.y);
    ctx.lineTo(exitNode.position.x - exitNode.shape.radius, exitNode.position.y);
    ctx.stroke();
    ctx.restore();

    for (let r = 0; r < CONFIG.rows; r++) {
      for (let c = 0; c < CONFIG.cols; c++) {
        drawTile(tiles[r][c]);
      }
    }

    // Draw moving blocker lanes (telegraph path before blocker moves)
    for (const b of activeBlockers) {
      const lx = LAYOUT.playfield.x + b.col * cellW + 4;
      const ly = LAYOUT.playfield.y + b.minRow * cellH + 4;
      const lw = cellW - 8;
      const lh = (b.maxRow - b.minRow + 1) * cellH - 8;
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.06)';
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      roundRect(lx, ly, lw, lh, 10);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Draw moving blockers (Level 2+)
    for (const b of activeBlockers) {
      const bx = LAYOUT.playfield.x + b.col * cellW + 10;
      const by = LAYOUT.playfield.y + b.currentRow * cellH + 10;
      const bw = cellW - 20;
      const bh = cellH - 20;
      ctx.save();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.5;
      roundRect(bx, by, bw, bh, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fecaca';
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BLOCKER', bx + bw / 2, by + bh / 2);
      ctx.restore();
    }

    drawNode(powerSource, 'PWR', '#fbbf24', '#4ade80');
    drawNode(exitNode, 'EXIT', '#22c55e', '#4ade80');

    if (circuitComplete || levelFailed) {
      ctx.save();
      const bw = 380;
      const bh = 38;
      const bx = (w - bw) / 2;
      const by = playfield.y + playfield.h - bh - 12;
      ctx.fillStyle = levelFailed ? 'rgba(127, 29, 29, 0.92)' : 'rgba(20, 83, 45, 0.92)';
      ctx.strokeStyle = levelFailed ? '#f87171' : '#4ade80';
      ctx.lineWidth = 2;
      roundRect(bx, by, bw, bh, 19);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = levelFailed ? '#fee2e2' : '#dcfce7';
      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const msg = levelFailed
        ? `${failureReason} Press R or Retry.`
        : currentLevelIndex < LEVELS.length - 1
        ? 'Success: power reached EXIT! Click Next Level or Retry.'
        : 'Level 2 Complete! Power reached EXIT. Retry or R to replay.';
      ctx.fillText(msg, w / 2, by + bh / 2 + 0.5);
      ctx.restore();
    }

    // Footer status strip
    ctx.fillStyle = 'rgba(239, 246, 255, 0.96)';
    ctx.fillRect(footer.x, footer.y, footer.w, footer.h);
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, footer.y);
    ctx.lineTo(w, footer.y);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '400 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const level = LEVELS[currentLevelIndex];
    const displayVal = frozenTime !== null
      ? frozenTime
      : level.timeLimit !== null
      ? timeRemaining
      : elapsedRun;
    const displaySec = Math.ceil(displayVal);
    const mm = String(Math.floor(displaySec / 60)).padStart(2, '0');
    const ss = String(displaySec % 60).padStart(2, '0');
    const timeLabel = level.timeLimit !== null ? 'Left' : 'Time';
    const progressText = `L${level.id}  ·  Powered: ${Math.min(poweredCount, level.goalPathTiles)}/${level.goalPathTiles}`;
    const hudReadout = circuitComplete
      ? `${progressText}  ·  Score: ${score}  ·  ${timeLabel}: ${mm}:${ss} (Frozen)`
      : levelFailed
      ? `${progressText}  ·  Time Expired`
      : `${progressText}  ·  Moves: ${moveCount}  ·  ${timeLabel}: ${mm}:${ss}`;
    ctx.fillText(hudReadout, 20, footer.y + footer.h / 2);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.fillText('Arrows/WASD: Select  ·  Space/Enter/Click: Rotate  ·  H: Hint  ·  R: Retry', w / 2, footer.y + footer.h / 2);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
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
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleBlur);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  if (muteBtn) {
    muteBtn.addEventListener('click', toggleMute);
  }
  if (retryBtn) {
    retryBtn.addEventListener('click', resetBoard);
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (currentLevelIndex < LEVELS.length - 1) {
        loadLevel(currentLevelIndex + 1);
      }
    });
  }
  if (playAgainBtn) {
    playAgainBtn.addEventListener('click', () => {
      loadLevel(0);
    });
  }

  window.__circuitShuffle = {
    logicalWidth: CONFIG.logicalWidth,
    logicalHeight: CONFIG.logicalHeight,
    mapPointerToLogical,
    resetBoard,
    selectCell,
    rotateCell,
    getLayout: () => LAYOUT,
    getObjects: () => ({ tiles, powerSource, exitNode }),
    getState: () => ({ circuitComplete, hasCredited, completionCount, showHint, moveCount, selectedCell, heldKeys: [...heldKeys] }),
  };

  initTrainingBoard();
  resizeCanvas();
  requestAnimationFrame(loop);
})();
