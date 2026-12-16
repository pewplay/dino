// T-Rex Dino — PewPlay
// Runner a scorrimento: il dinosauro corre da solo, si salta sopra rocce e piante spinose e ci si abbassa
// sotto gli scarabei volanti. Tutta la grafica è disegnata in codice, i suoni sono generati con WebAudio.
// Script classico (niente moduli): funziona anche aprendo index.html con doppio clic.
(function () {
  'use strict';

  const GAME_ID = 'dino';
  const WH = 240, GY = 196;            // altezza del mondo e linea del terreno (unità del mondo)
  const MINW = 340, WIDE_W = 640, MAXW = 1100;       // larghezza visibile del mondo: minima e massima
  const DINO_X = 46;
  const LEVELS = ['Easy', 'Normal', 'Fast'];
  const START_SPEED = [290, 360, 440], ACCEL = [5, 7, 9], MAX_SPEED = [700, 860, 1000];
  const GRAV = 2500, JUMP_V = 760, HOLD_T = 0.2;

  // ── colori: due palette che seguono il tema del sito ──
  const THEMES = {
    light: {
      bg: '#f7ecd2', sky: '#bfe3f2', skyBot: '#fdf3d8', hill: '#ecd9ae', hill2: '#e3c48d', mesa: '#e0a878', mesa2: '#c97b4a', ground: '#eed9ac', ground2: '#e2c78d', line: '#b98a4e', pebble: '#cdb083', shadow: 'rgba(120,80,30,.28)', dust: 'rgba(214,182,120,.55)',
      dino: '#2f9e6b', dinoDark: '#23794f', belly: '#bfe6cf', eye: '#ffffff', pupil: '#161622',
      rock: '#8a7f72', rockHi: '#a89d90', plant: '#3b8f4f', plantHi: '#5bb06e', bug: '#c2410c', bugHi: '#e2683a', wing: '#f6d9a8',
      cloud: '#ffffff', sun: '#ffd36b', text: '#161622', muted: '#5f5f73', 
    },
    dark: {
      bg: '#241a20', sky: '#1c2438', skyBot: '#7a4a3a', hill: '#4a3438', hill2: '#5a3d34', mesa: '#54383c', mesa2: '#6e4638', ground: '#3d2f28', ground2: '#33261f', line: '#8a6547', pebble: '#544236', shadow: 'rgba(0,0,0,.4)', dust: 'rgba(160,120,80,.4)',
      dino: '#3cc488', dinoDark: '#2b9a69', belly: '#1f6345', eye: '#ffffff', pupil: '#0a0a0f',
      rock: '#77717e', rockHi: '#8f899a', plant: '#4cae68', plantHi: '#6cc985', bug: '#f0703a', bugHi: '#ff935f', wing: '#ffd9a0',
      cloud: '#212a3d', sun: '#e9e4cf', text: '#f2f2f7', muted: '#a1a1b3', 
    },
  };
  let COL = THEMES.dark;
  function applyTheme() {
    const t = (window.PewPlayTheme && window.PewPlayTheme.get()) || 'dark';
    COL = THEMES[t] || THEMES.dark;
  }
  applyTheme();
  window.addEventListener('pewplay-theme', applyTheme);

  const store = {
    get(k, d) { try { const v = localStorage.getItem(GAME_ID + ':' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(GAME_ID + ':' + k, JSON.stringify(v)); } catch (e) { /* bloccato */ } },
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ── DOM ──
  const $ = id => document.getElementById(id);
  const canvas = $('game'), ctx = canvas.getContext('2d');
  const overlay = $('overlay'), ovTitle = $('ov-title'), ovText = $('ov-text');
  const startEl = $('start'), recordEl = $('record');
  const ovPrimary = $('ov-primary'), ovSecondary = $('ov-secondary');
  const btnPause = $('btn-pause'), btnSound = $('btn-sound'), btnFs = $('btn-fullscreen');
  const hudMode = $('hud-mode'), hudModeName = $('hud-mode-name'), hudModeSub = $('hud-mode-sub');
  const scoreEl = $('scoreboard'), sbScore = $('sb-score'), sbBest = $('sb-best');
  const touchEl = $('touch-controls'), btnJump = $('btn-jump'), btnDuck = $('btn-duck');
  const segBtns = Array.from(document.querySelectorAll('.seg-btn'));

  // ── stato ──
  let W = 0, H = 0, dpr = 1;
  let level = clamp(store.get('level', 1) | 0, 0, 2);
  let soundOn = store.get('sound', true);
  let state = 'menu';            // menu | playing | paused | over
  let dino, obstacles, clouds, pebbles, speed, dist, score, nextGap, flashT, hintT, overT, newBest;
  let jumpHeld = false, duckHeld = false;
  let dust = [], dustT = 0;
  let ovActions = {};
  let time = 0;
  let touchUI = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const srStatus = $('sr-status');
  function announce(msg) { if (srStatus) srStatus.textContent = msg; }

  // ── suoni ──
  let actx = null;
  function audio() {
    if (!soundOn) return null;
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { actx = new AC(); } catch (e) { return null; }
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(f, dur, type, vol, delay, f2) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.1, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const sfx = {
    jump() { tone(380, 0.14, 'triangle', 0.09, 0, 720); },
    land() { tone(140, 0.05, 'sine', 0.05); },
    point() { tone(880, 0.07, 'triangle', 0.07); tone(1320, 0.1, 'triangle', 0.07, 0.07); },
    crash() { tone(220, 0.35, 'sawtooth', 0.08, 0, 70); tone(110, 0.3, 'square', 0.04, 0.05); },
    best() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.2, 'triangle', 0.09, i * 0.09)); },
    click() { tone(660, 0.04, 'sine', 0.05); },
  };

  // ── layout: scena a tutto schermo, zero barre ──
  // HUD nel DOM sopra il cielo: modalità alto-sinistra, punteggio grande
  // alto-centro, fullscreen rosso + pausa/audio alto-destra, JUMP/DUCK
  // fantasma in basso (solo touch). In verticale il terreno sale e sotto
  // resta il primo piano del deserto, dove stanno i pulsanti.
  let SAFE = { t: 0, r: 0, b: 0, l: 0 };
  let view = { x: 0, y: 0, s: 1, w: 300, h: 200, vw: 400, top: 0, extra: 0 };
  function readSafe() {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(d);
    const cs = getComputedStyle(d);
    SAFE = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    d.remove();
  }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    readSafe();
    layout();
  }
  function layout() {
    const pref = W > H ? WIDE_W : MINW;
    const s = W / pref;
    const fullTop = H / s - WH;
    const top = fullTop > 180 ? 0.68 * (H / s) - GY : fullTop;
    view = { x: 0, y: 0, s, w: W, h: H, vw: pref, top, extra: H / s - top - WH };
  }

  // ── partita ──
  function newRun() {
    dino = { y: 0, vy: 0, air: false, hold: 0, duck: false, legT: 0, dead: false, blink: 0 };
    obstacles = [];
    speed = START_SPEED[level];
    dist = 0; score = 0; flashT = 0; hintT = 4; overT = 0; newBest = false;
    nextGap = speed * 1.4; dust = [];
    clouds = [];
    for (let i = 0; i < 5; i++) clouds.push({ x: rnd(0, 1200), y: rnd(26, 90), w: rnd(46, 80) });
    pebbles = [];
    for (let i = 0; i < 24; i++) pebbles.push({ x: rnd(0, 1200), y: rnd(8, 36), w: rnd(3, 9) });
  }
  function best() { return store.get('best-' + level, 0); }

  function spawn() {
    const x = view.vw + 40;
    const r = Math.random();
    const bugsOk = score > 250;
    if (bugsOk && r < 0.22) {
      // scarabeo volante: basso (salta), medio (abbassati), alto (passa sotto correndo)
      const k = Math.floor(Math.random() * 3);
      const bottom = [14, 34, 60][k];
      obstacles.push({ t: 'bug', x, w: 40, h: 22, by: bottom, flap: rnd(0, 1) });
    } else if (r < 0.55) {
      const w = rnd(28, 40), h = rnd(20, 28);
      obstacles.push({ t: 'rock', x, w, h, by: 0 });
    } else {
      const n = score > 120 ? 1 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);
      const stems = [];
      let wx = 0;
      for (let i = 0; i < n; i++) { const sh = rnd(32, 52), sw = rnd(15, 19); stems.push({ dx: wx, w: sw, h: sh, arms: Math.random() < 0.7 }); wx += sw + rnd(4, 8); }
      obstacles.push({ t: 'plant', x, w: wx - 4, h: Math.max(...stems.map(s => s.h)), by: 0, stems });
    }
    const o = obstacles[obstacles.length - 1];
    nextGap = o.w + speed * rnd(0.62, 1.25) + 60;
  }

  // scatole per gli urti (coordinate del mondo, y verso l'alto dal terreno)
  function dinoBoxes() {
    const x = DINO_X, y = dino.y;
    if (dino.duck && !dino.air) return [{ x: x + 4, y: y + 2, w: 50, h: 22 }];
    return [{ x: x + 7, y: y + 4, w: 22, h: 28 }, { x: x + 22, y: y + 30, w: 20, h: 15 }];
  }
  function obsBox(o) { return { x: o.x + 3, y: o.by + 2, w: o.w - 6, h: o.h - 5 }; }
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  function update(dt) {
    time += dt;
    speed = Math.min(MAX_SPEED[level], speed + ACCEL[level] * dt);
    const dx = speed * dt;
    dist += dx;
    const before = Math.floor(score / 100);
    score = Math.floor(dist / 10);
    if (Math.floor(score / 100) > before) { if (!reduced) flashT = 1; sfx.point(); announce('Score ' + score); }
    flashT = Math.max(0, flashT - dt);
    hintT = Math.max(0, hintT - dt);

    // dinosauro
    dino.duck = duckHeld;
    if (dino.air) {
      let g = GRAV;
      if (jumpHeld && dino.hold < HOLD_T && dino.vy > 0) { g *= 0.42; dino.hold += dt; }
      if (duckHeld) g *= 3.2;
      dino.vy -= g * dt;
      dino.y += dino.vy * dt;
      if (dino.y <= 0) { dino.y = 0; dino.vy = 0; dino.air = false; sfx.land();
        if (!reduced) for (let i = 0; i < 6; i++) dust.push({ x: DINO_X + rnd(2, 30), y: 2, vx: rnd(-70, -15), vy: rnd(8, 30), r: rnd(2.5, 5), t: 0 }); }
    } else if (jumpQueued) {
      jump();
    }
    dino.legT += dt * speed / 40;
    if (!reduced) {
      dustT -= dt;
      if (!dino.air && dustT <= 0) { dustT = 0.09; dust.push({ x: DINO_X + 6, y: 2, vx: -speed * 0.16, vy: rnd(6, 20), r: rnd(2.5, 5), t: 0 }); }
      for (const p of dust) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 26 * dt; p.r += 7 * dt; }
      dust = dust.filter(p => p.t < 0.55);
    }
    dino.blink -= dt; if (dino.blink < -3) dino.blink = 0.12;

    // ostacoli
    for (const o of obstacles) { o.x -= dx; o.flap = (o.flap || 0) + dt * 6; }
    obstacles = obstacles.filter(o => o.x + o.w > -20);
    nextGap -= dx;
    if (nextGap <= 0) spawn();
    for (const c of clouds) { c.x -= dx * 0.15; if (c.x + c.w < -20) { c.x = view.vw + rnd(20, 300); c.y = rnd(26, 90); } }
    for (const p of pebbles) { p.x -= dx; if (p.x < -10) { p.x = view.vw + rnd(0, 80); p.y = rnd(8, 36); } }

    const boxes = dinoBoxes();
    for (const o of obstacles) {
      if (o.x > DINO_X + 70) continue;
      const b = obsBox(o);
      if (boxes.some(a => overlap(a, b))) { crash(); return; }
    }
  }
  let jumpQueued = false;
  let frozen = false;   // solo disposizioni screenshot/prove (__dino.arrange)
  function jump() {
    jumpQueued = false;
    if (dino.air || state !== 'playing') return;
    dino.air = true; dino.vy = JUMP_V; dino.hold = 0;
    sfx.jump();
  }
  function pressJump() {
    if (state !== 'playing') return;
    jumpHeld = true;
    if (!dino.air) jump(); else if (dino.y < 28 && dino.vy < 0) jumpQueued = true;   // salto prenotato poco prima di atterrare
  }
  function releaseJump() { jumpHeld = false; }

  function crash() {
    dino.dead = true;
    state = 'over';
    jumpHeld = false; duckHeld = false; jumpQueued = false; padPress.clear(); paintTouchBtns();
    sfx.crash();
    const b = best();
    if (score > b) { store.set('best-' + level, score); newBest = b > 0; }
    overT = performance.now();
    setTimeout(() => {
      if (state !== 'over') return;
      if (newBest) sfx.best();
      announce('Game over. Score ' + score + (newBest ? '. New best!' : '.'));
      showActions('Game over', 'Score ' + score + (newBest ? ' · New best!' : '') + '\n' + LEVELS[level] + ' best: ' + best(), 'Run again', startRun, 'Main menu', openMenu);
    }, 550);
  }

  // ── disegno ──
  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function fillRR(x, y, w, h, r, c) { ctx.fillStyle = c; rr(x, y, w, h, r); ctx.fill(); }

  // il dinosauro: (0,0) = punto a terra in basso a sinistra; il disegno va verso l'alto (y negative)
  function drawDino() {
    const d = dino;
    ctx.save();
    ctx.translate(DINO_X, GY - d.y);
    const step = d.air || d.dead ? 0 : (Math.floor(d.legT) % 2);
    if (d.duck && !d.air && !d.dead) {
      // corpo basso e allungato
      ctx.fillStyle = COL.dino;
      ctx.beginPath(); ctx.moveTo(2, -16); ctx.lineTo(-10, -20); ctx.lineTo(6, -24); ctx.closePath(); ctx.fill();
      fillRR(2, -26, 40, 20, 9, COL.dino);
      fillRR(10, -16, 24, 8, 4, COL.belly);
      fillRR(34, -30, 24, 15, 6, COL.dino);
      fillRR(50, -21, 8, 4, 2, COL.dinoDark);
      eye(48, -25);
      legs(step, -8, 10, 26);
    } else {
      ctx.fillStyle = COL.dino;
      ctx.beginPath(); ctx.moveTo(6, -18); ctx.lineTo(-10, -26); ctx.lineTo(8, -32); ctx.closePath(); ctx.fill();
      fillRR(4, -38, 28, 28, 11, COL.dino);
      fillRR(12, -30, 14, 16, 6, COL.belly);
      fillRR(20, -42, 12, 14, 5, COL.dino);
      fillRR(20, -50, 25, 17, 6, COL.dino);
      ctx.fillStyle = COL.dinoDark;
      for (const [px, py] of [[8, -40], [15, -43], [22, -44]]) { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 4, py - 6); ctx.lineTo(px + 8, py); ctx.closePath(); ctx.fill(); }
      ctx.beginPath(); ctx.arc(11, -32, 3.2, 0, Math.PI * 2); ctx.arc(17, -26, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(40, -36); ctx.lineTo(43, -36); ctx.lineTo(41.5, -32.5); ctx.closePath(); ctx.fill();
      fillRR(37, -40, 8, 4, 2, COL.dinoDark);
      fillRR(29, -28, 8, 4, 2, COL.dinoDark);
      eye(33, -44);
      legs(step, -12, 10, 20);
    }
    ctx.restore();
  }
  function eye(x, y) {
    if (dino.dead) {
      ctx.strokeStyle = COL.pupil; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); ctx.stroke();
      return;
    }
    ctx.fillStyle = COL.eye; ctx.beginPath(); ctx.arc(x, y, 3.6, 0, Math.PI * 2); ctx.fill();
    if (dino.blink > 0) { ctx.fillStyle = COL.dino; ctx.fillRect(x - 4, y - 4, 8, 5); return; }
    ctx.fillStyle = COL.pupil; ctx.beginPath(); ctx.arc(x + 1, y, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  function legs(step, top, x1, x2) {
    const l1 = step === 1 ? -4 : 0, l2 = step === 0 && !dino.air && !dino.dead ? -4 : 0;
    fillRR(x1, top, 7, -top + l1, 3, COL.dinoDark);
    fillRR(x2, top, 7, -top + l2, 3, COL.dinoDark);
  }

  function drawObstacle(o) {
    const base = GY - o.by;
    if (o.t === 'rock') {
      ctx.fillStyle = COL.rock;
      ctx.beginPath();
      ctx.moveTo(o.x, base); ctx.lineTo(o.x + o.w * 0.12, base - o.h * 0.6); ctx.lineTo(o.x + o.w * 0.42, base - o.h);
      ctx.lineTo(o.x + o.w * 0.78, base - o.h * 0.86); ctx.lineTo(o.x + o.w, base - o.h * 0.3); ctx.lineTo(o.x + o.w, base); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = COL.rockHi; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(o.x + o.w * 0.55, base - o.h * 0.8); ctx.lineTo(o.x + o.w * 0.45, base - o.h * 0.45); ctx.lineTo(o.x + o.w * 0.6, base - o.h * 0.2); ctx.stroke();
      ctx.fillStyle = COL.rockHi;
      ctx.beginPath(); ctx.moveTo(o.x + o.w * 0.42, base - o.h); ctx.lineTo(o.x + o.w * 0.78, base - o.h * 0.86); ctx.lineTo(o.x + o.w * 0.5, base - o.h * 0.55); ctx.closePath(); ctx.fill();
    } else if (o.t === 'plant') {
      for (const s of o.stems) {
        const x = o.x + s.dx;
        fillRR(x, base - s.h, s.w, s.h, s.w / 2, COL.plant);
        fillRR(x + s.w * 0.3, base - s.h + 6, s.w * 0.22, s.h - 12, 3, COL.plantHi);
        ctx.fillStyle = '#e2683a'; ctx.beginPath(); ctx.arc(x + s.w / 2, base - s.h - 1, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.arc(x + s.w / 2, base - s.h - 1, 1.3, 0, Math.PI * 2); ctx.fill();
        if (s.arms) {
          fillRR(x - 6, base - s.h * 0.62, 7, 5, 2.5, COL.plant);
          fillRR(x - 6, base - s.h * 0.62 - 10, 6, 14, 3, COL.plant);
          fillRR(x + s.w - 1, base - s.h * 0.48, 7, 5, 2.5, COL.plant);
          fillRR(x + s.w, base - s.h * 0.48 - 9, 6, 12, 3, COL.plant);
        }
      }
    } else {
      // scarabeo volante
      const y = base - o.h, up = Math.sin(o.flap * 3) > 0;
      ctx.fillStyle = COL.wing;
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.ellipse(o.x + 20, y + (up ? -2 : 8), 12, up ? 9 : 5, up ? -0.5 : 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = COL.bug;
      ctx.beginPath(); ctx.ellipse(o.x + 22, y + 12, 17, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COL.bugHi;
      ctx.beginPath(); ctx.ellipse(o.x + 25, y + 9, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COL.bug;
      ctx.beginPath(); ctx.arc(o.x + 5, y + 12, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COL.eye; ctx.beginPath(); ctx.arc(o.x + 3.5, y + 10.5, 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = COL.bug; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (const lx of [16, 23, 30]) { ctx.beginPath(); ctx.moveTo(o.x + lx, y + 20); ctx.lineTo(o.x + lx - 3, y + 27); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 2.4;
      for (const sx of [24, 31]) { ctx.beginPath(); ctx.moveTo(o.x + sx, y + 4); ctx.lineTo(o.x + sx, y + 20); ctx.stroke(); }
    }
  }

  function mesas(par, base, hMax, col, col2, seed) {
    // altopiani piatti del canyon, parallasse deterministica
    const vw = view.vw, span = 340;
    const off = (dist * par + seed) % span;
    ctx.fillStyle = col;
    for (let x = -off - span; x < vw + span; x += span) {
      const h1 = hMax * (0.75 + 0.25 * Math.sin((x + seed) * 0.01));
      ctx.beginPath();
      ctx.moveTo(x, base); ctx.lineTo(x + 34, base - h1); ctx.lineTo(x + 150, base - h1);
      ctx.lineTo(x + 186, base); ctx.closePath(); ctx.fill();
      ctx.fillStyle = col2;
      ctx.fillRect(x + 44, base - h1 + 12, 96, 5);
      ctx.fillRect(x + 56, base - h1 + 26, 72, 4);
      ctx.fillStyle = col;
      const h2 = hMax * 0.55;
      ctx.beginPath();
      ctx.moveTo(x + 200, base); ctx.lineTo(x + 226, base - h2); ctx.lineTo(x + 292, base - h2);
      ctx.lineTo(x + 316, base); ctx.closePath(); ctx.fill();
    }
  }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    syncHud();
    if (state === 'menu' || !dino) return;
    const v = view;
    ctx.setTransform(v.s * dpr, 0, 0, v.s * dpr, 0, v.top * v.s * dpr);
    const vw = v.vw, topY = -v.top - 2, botY = WH + Math.max(0, v.extra) + 4;
    const sky = ctx.createLinearGradient(0, topY, 0, GY);
    sky.addColorStop(0, COL.sky); sky.addColorStop(1, COL.skyBot);
    ctx.fillStyle = sky; ctx.fillRect(0, topY, vw, GY - topY);
    // sole con alone
    const sunX = vw - 78, sunY = Math.max(topY + 52, 40 - v.top * 0.4);
    ctx.globalAlpha = 0.35; ctx.fillStyle = COL.sun;
    ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(sunX, sunY, 19, 0, Math.PI * 2); ctx.fill();
    for (const c of clouds) {
      ctx.fillStyle = COL.cloud;
      fillRR(c.x, c.y - v.top * 0.35, c.w, 14, 7, COL.cloud);
      ctx.beginPath(); ctx.arc(c.x + c.w * 0.4, c.y - v.top * 0.35 + 2, c.w * 0.18, 0, Math.PI * 2); ctx.fill();
    }
    mesas(0.03, GY, 132, COL.hill, COL.hill2, 120);
    mesas(0.06, GY, 92, COL.mesa, COL.mesa2, 40);
    // uccelli lontani
    ctx.strokeStyle = COL.muted; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const bx = ((i * 173 + 60 - dist * 0.05) % (vw + 80) + vw + 80) % (vw + 80) - 40;
      const by = 26 - v.top * 0.3 + (i % 3) * 15 + Math.sin(time * 2 + i) * 2;
      const flap = Math.sin(time * 6 + i * 1.7) * 3;
      ctx.beginPath();
      ctx.moveTo(bx - 7, by + flap); ctx.quadraticCurveTo(bx - 2, by - 3, bx, by);
      ctx.quadraticCurveTo(bx + 2, by - 3, bx + 7, by + flap);
      ctx.stroke();
    }
    hills(COL.hill, 0.14, 30, 172, 0.012);
    mesas(0.2, GY, 52, COL.mesa2, COL.mesa, 210);
    hills(COL.hill2, 0.3, 18, 186, 0.02);
    // terreno e primo piano
    const gg = ctx.createLinearGradient(0, GY, 0, botY);
    gg.addColorStop(0, COL.ground); gg.addColorStop(1, COL.ground2);
    ctx.fillStyle = gg; ctx.fillRect(0, GY, vw, botY - GY);
    ctx.fillStyle = COL.line; ctx.fillRect(0, GY - 1, vw, 2.5);
    ctx.globalAlpha = 0.5; ctx.fillStyle = COL.pebble;
    for (let i = 1; i <= 4; i++) {
      const yy = GY + i * 26 + (v.extra > 60 ? i * v.extra / 6 : 0);
      if (yy < botY - 4) ctx.fillRect(0, yy, vw, 1.6);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = COL.pebble;
    for (const p of pebbles) {
      ctx.fillRect(p.x, GY + p.y, p.w, 2);
      if (v.extra > 60) ctx.fillRect((p.x * 1.7) % vw, GY + 60 + (p.y * 3.1) % Math.max(30, v.extra - 40), p.w + 3, 2.6);
    }
    // ciuffi d'erba secca che scorrono col terreno
    ctx.strokeStyle = COL.line; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    const tuftOff = dist % 130;
    for (let x = -tuftOff; x < vw; x += 130) {
      const tx = x + 60;
      ctx.beginPath();
      ctx.moveTo(tx, GY + 3); ctx.lineTo(tx - 4, GY - 7);
      ctx.moveTo(tx + 4, GY + 3); ctx.lineTo(tx + 5, GY - 9);
      ctx.moveTo(tx + 8, GY + 3); ctx.lineTo(tx + 13, GY - 6);
      ctx.stroke();
    }
    for (const o of obstacles) drawObstacle(o);
    // ombra del dinosauro + polvere
    ctx.fillStyle = COL.shadow;
    const shW = 30 * Math.max(0.35, 1 - dino.y / 190);
    ctx.beginPath(); ctx.ellipse(DINO_X + 24, GY + 5, shW, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COL.dust;
    for (const p of dust) {
      ctx.globalAlpha = Math.max(0, 0.8 - p.t * 1.4);
      ctx.beginPath(); ctx.arc(p.x, GY - p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawDino();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function hills(c, par, amp, base, freq) {
    const off = dist * par;
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.moveTo(0, GY);
    for (let x = 0; x <= view.vw + 10; x += 10) {
      const t = (x + off) * freq;
      ctx.lineTo(x, base - amp * (0.5 + 0.5 * Math.sin(t) * Math.sin(t * 0.37 + 1)));
    }
    ctx.lineTo(view.vw + 10, GY); ctx.closePath(); ctx.fill();
  }
  function pad5(n) { return String(n).padStart(5, '0'); }
  // HUD nel DOM: modalità alto-sinistra, punteggio grande alto-centro,
  // JUMP/DUCK fantasma solo touch e solo in partita. Niente pillole.
  let hudCache = '';
  function syncHud() {
    const inGame = state !== 'menu' && !!dino;
    hudMode.classList.toggle('hidden', !inGame);
    scoreEl.classList.toggle('hidden', !inGame);
    btnPause.classList.toggle('hidden', !inGame);
    touchEl.classList.toggle('hidden', !(inGame && touchUI && state === 'playing'));
    if (!inGame) { hudCache = ''; return; }
    const hint = hintT > 0 && state === 'playing'
      ? (touchUI ? 'Tap JUMP · hold DUCK' : 'Space jump · Down duck') : '';
    const sub = hint || ('Endless run · best ' + Math.max(best(), score));
    const flash = flashT > 0 && Math.floor(flashT * 8) % 2 === 0;
    const key = [level, score, best(), sub, flash].join('|');
    if (key === hudCache) return;
    hudCache = key;
    hudModeName.textContent = LEVELS[level] + ' pace';
    hudModeSub.textContent = sub;
    sbScore.textContent = pad5(score);
    sbScore.classList.toggle('flash', flash);
    sbBest.textContent = pad5(Math.max(best(), score));
  }

  // ── ciclo ──
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    if (state === 'playing' && !frozen) {
      // passi piccoli: niente ostacoli "saltati" a velocità alte
      const n = Math.ceil(dt / 0.01);
      for (let i = 0; i < n && state === 'playing'; i++) update(dt / n);
    }
    draw();
    requestAnimationFrame(frame);
  }

  // ── schermate ──
  function paintLevel() {
    segBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.level) === level)));
    const b = best();
    recordEl.textContent = b ? LEVELS[level] + ' best: ' + b : '';
  }
  function startRun() {
    frozen = false;
    newRun();
    announce('Run started. ' + LEVELS[level] + ' pace.');
    state = 'playing';
    last = performance.now();
    hideOverlay();
    layout();
  }
  function openMenu() {
    state = 'menu';
    overlay.classList.add('hidden');
    startEl.classList.remove('hidden');
    startEl.scrollTop = 0;
    paintLevel();
  }
  function showActions(title, text, primary, onPrimary, secondary, onSecondary) {
    ovTitle.textContent = title;
    ovText.textContent = text;
    ovPrimary.textContent = primary;
    ovSecondary.textContent = secondary || '';
    ovSecondary.classList.toggle('hidden', !secondary);
    ovActions = { primary: onPrimary, secondary: onSecondary };
    overlay.classList.remove('hidden');
    ovPrimary.focus();
  }
  function hideOverlay() { overlay.classList.add('hidden'); startEl.classList.add('hidden'); }
  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    jumpHeld = false; duckHeld = false; jumpQueued = false; padPress.clear(); paintTouchBtns();
    announce('Paused. Score ' + score + '.');
    showActions('Paused', 'Score ' + score, 'Resume', resume, 'Main menu', openMenu);
  }
  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    last = performance.now();
    hideOverlay();
  }
  function setSound(on) {
    soundOn = on; store.set('sound', on);
    btnSound.setAttribute('aria-pressed', String(on));
    btnSound.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
  }

  // ── input ──
  const padPress = new Map();      // pointerId → 'jump' | 'duck' | 'field'
  function syncPads() {
    const vals = Array.from(padPress.values());
    duckHeld = vals.indexOf('duck') >= 0 || keyDuck;
    const j = vals.indexOf('jump') >= 0 || vals.indexOf('field') >= 0 || keyJump;
    if (j && !jumpHeld) pressJump(); else if (!j) releaseJump();
  }
  let keyJump = false, keyDuck = false;
  function paintTouchBtns() {
    const vals = Array.from(padPress.values());
    btnJump.classList.toggle('on', vals.indexOf('jump') >= 0);
    btnDuck.classList.toggle('on', vals.indexOf('duck') >= 0);
  }
  canvas.addEventListener('pointerdown', e => {
    audio();
    if (e.pointerType === 'touch' && !touchUI) { touchUI = true; layout(); }
    if (state !== 'playing') return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
    padPress.set(e.pointerId, 'field');
    syncPads();
  });
  const up = e => { if (padPress.delete(e.pointerId)) { paintTouchBtns(); syncPads(); } };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  // pulsanti touch veri (DOM): JUMP a destra, DUCK a sinistra, fantasma
  // a riposo e ben visibili mentre premuti; multitouch indipendente
  for (const [btn, id] of [[btnJump, 'jump'], [btnDuck, 'duck']]) {
    btn.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); audio();
      if (e.pointerType === 'touch' && !touchUI) touchUI = true;
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
      padPress.set(e.pointerId, id); paintTouchBtns(); syncPads();
    });
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('contextmenu', e => e.preventDefault());
  }

  const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'], DUCK_KEYS = ['ArrowDown', 'KeyS'];
  document.addEventListener('keydown', e => {
    const onButton = e.target && e.target.tagName === 'BUTTON';
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
      if (e.code === 'Escape' && fsElement()) return; // Esc esce dal fullscreen, niente pausa
      e.preventDefault();
      if (state === 'playing') pause(); else if (state === 'paused') resume();
      return;
    }
    if (e.code === 'KeyM' && !e.repeat) { setSound(!soundOn); return; }
    if (!startEl.classList.contains('hidden')) return;   // schermata iniziale: tastiera ai pulsanti
    if (!overlay.classList.contains('hidden')) {
      if ((e.code === 'Enter' || e.code === 'Space') && !onButton && !e.repeat) {
        e.preventDefault();
        if (state === 'over' && performance.now() - overT < 700) return;   // niente ripartenze per sbaglio
        if (ovActions.primary) ovActions.primary();
      }
      return;
    }
    if (JUMP_KEYS.indexOf(e.code) >= 0 || DUCK_KEYS.indexOf(e.code) >= 0) {
      e.preventDefault();
      if (onButton) e.target.blur();
      if (JUMP_KEYS.indexOf(e.code) >= 0) keyJump = true; else keyDuck = true;
      audio();
      syncPads();
    }
  });
  document.addEventListener('keyup', e => {
    if (JUMP_KEYS.indexOf(e.code) >= 0) keyJump = false;
    else if (DUCK_KEYS.indexOf(e.code) >= 0) keyDuck = false;
    else return;
    syncPads();
  });

  function press(btn, fn) { btn.addEventListener('click', e => { audio(); sfx.click(); btn.blur(); fn(e); }); }
  segBtns.forEach(b => press(b, () => { level = Number(b.dataset.level); store.set('level', level); paintLevel(); }));
  press($('btn-play'), startRun);
  press(ovPrimary, () => { if (state === 'over' && performance.now() - overT < 700) return; if (ovActions.primary) ovActions.primary(); });
  press(ovSecondary, () => ovActions.secondary && ovActions.secondary());
  press(btnPause, () => { if (state === 'playing') pause(); else if (state === 'paused') resume(); });
  press(btnSound, () => setSound(!soundOn));
  for (const b of [btnPause, btnSound, btnFs]) b.addEventListener('pointerdown', e => e.stopPropagation());
  // ── fullscreen: pulsante rosso dentro il gioco, anche in menu ──
  // Safari iPhone non ha il fullscreen degli elementi: pulsante nascosto.
  // Se la richiesta viene rifiutata (iframe senza allowfullscreen) si nasconde.
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    const el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  press(btnFs, () => {
    try {
      let pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        const el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(() => btnFs.classList.add('hidden'));
    } catch (err) { btnFs.classList.add('hidden'); }
  });

  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('blur', () => { keyJump = false; keyDuck = false; padPress.clear(); paintTouchBtns(); if (dino) syncPads(); pause(); });
  window.addEventListener('resize', resize);

  // ── disposizioni per screenshot/prove (non toccano salvataggi) ──
  function arrange(n) {
    newRun();
    frozen = true; state = 'playing'; hintT = 0; flashT = 0;
    hideOverlay(); layout();
    const plant = (x, hs) => {
      const stems = []; let wx = 0;
      for (const h of hs) { stems.push({ dx: wx, w: 17, h, arms: true }); wx += 23; }
      return { t: 'plant', x, w: wx - 6, h: Math.max(...hs), by: 0, stems };
    };
    if (n === 1) {
      score = 128; dist = 1280; speed = START_SPEED[level];
      dino.y = 62; dino.air = true; dino.vy = 120;
      obstacles = [plant(120, [44, 52]), { t: 'rock', x: 330, w: 36, h: 26, by: 0 }, plant(500, [40])];
    } else if (n === 2) {
      score = 342; dist = 3420; speed = 520;
      dino.duck = true; duckHeld = true;
      obstacles = [{ t: 'bug', x: 96, w: 40, h: 22, by: 34, flap: 0.4 }, plant(320, [48, 38, 50]), { t: 'rock', x: 520, w: 32, h: 24, by: 0 }];
    } else {
      score = 517; dist = 5170; speed = 640;
      dino.legT = 1;
      obstacles = [{ t: 'bug', x: 260, w: 40, h: 22, by: 60, flap: 0.1 }, { t: 'rock', x: 430, w: 38, h: 28, by: 0 }, plant(560, [46, 54])];
    }
    clouds = [{ x: 180, y: 34, w: 64 }, { x: 420, y: 58, w: 52 }, { x: 560, y: 28, w: 70 }];
    draw();
  }
  window.__dino = {
    arrange,
    state: () => ({
      state, level, score, speed: Math.round(speed), frozen,
      dinoY: Math.round(dino ? dino.y : 0), air: !!(dino && dino.air), duck: !!(dino && dino.duck),
      obstacles: obstacles ? obstacles.map(o => ({ t: o.t, x: Math.round(o.x), by: o.by })) : [],
      best: best(), soundOn,
    }),
  };

  // ── avvio ──
  setSound(soundOn);
  resize();
  newRun();
  openMenu();
  requestAnimationFrame(t => { last = t; frame(t); });
})();
