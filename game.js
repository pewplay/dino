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
      bg: '#f7f7fa', sky: '#e7f1fa', hill: '#d3e4ef', hill2: '#c3d9e7', ground: '#efe3c8', line: '#c09a5c', pebble: '#d9c7a2',
      dino: '#2f9e6b', dinoDark: '#23794f', belly: '#bfe6cf', eye: '#ffffff', pupil: '#161622',
      rock: '#8a7f72', rockHi: '#a89d90', plant: '#3b8f4f', plantHi: '#5bb06e', bug: '#c2410c', bugHi: '#e2683a', wing: '#f6d9a8',
      cloud: '#ffffff', sun: '#ffd36b', text: '#161622', muted: '#5f5f73', pad: '#ffffff', padBorder: '#d6d5df',
    },
    dark: {
      bg: '#0a0a0f', sky: '#141a29', hill: '#1b2335', hill2: '#212b40', ground: '#29242d', line: '#7a6547', pebble: '#3a333e',
      dino: '#3cc488', dinoDark: '#2b9a69', belly: '#1f6345', eye: '#ffffff', pupil: '#0a0a0f',
      rock: '#77717e', rockHi: '#8f899a', plant: '#4cae68', plantHi: '#6cc985', bug: '#f0703a', bugHi: '#ff935f', wing: '#ffd9a0',
      cloud: '#212a3d', sun: '#e9e4cf', text: '#f2f2f7', muted: '#a1a1b3', pad: '#1c1c27', padBorder: '#33334a',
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
  const btnPause = $('btn-pause'), btnSound = $('btn-sound');
  const segBtns = Array.from(document.querySelectorAll('.seg-btn'));

  // ── stato ──
  let W = 0, H = 0, dpr = 1;
  let level = clamp(store.get('level', 1) | 0, 0, 2);
  let soundOn = store.get('sound', true);
  let state = 'menu';            // menu | playing | paused | over
  let dino, obstacles, clouds, pebbles, speed, dist, score, nextGap, flashT, hintT, overT, newBest;
  let jumpHeld = false, duckHeld = false;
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

  // ── layout: campo, barra in alto e comandi a schermo ──
  // margini dal bordo (README del template, punti 9 e 10): campo a 16 px, barra in alto a 24 px dai lati e
  // 16 px dall'alto, comandi a 24 px dai lati e 26 px dal fondo con 14 px dal campo; più la zona sicura.
  const EDGE = 16, HEAD_X = 24, HEAD_Y = 16, BTN_H = 44, BTN_W = 96, CTRL_SIDE = 24, CTRL_BOTTOM = 26, GAP = 14;
  let SAFE = { t: 0, r: 0, b: 0, l: 0 };
  let view = { x: 0, y: 0, s: 1, w: 300, h: 200, vw: 400, top: 0 };
  let pads = [];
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
  // il campo prende tutto il riquadro: la larghezza visibile del mondo è almeno MINW (640 se il riquadro è
  // largo), l'altezza in più diventa cielo sopra al mondo
  function fitField(x0, y0, x1, y1) {
    const bw = x1 - x0, bh = y1 - y0;
    if (bw <= 0 || bh <= 0) return null;
    const pref = bw > bh ? WIDE_W : MINW;
    const s = Math.min(bh / WH, bw / pref);
    let w = bw;
    if (w / s > MAXW) w = MAXW * s;
    return { s, w, h: bh, x: x0 + (bw - w) / 2, y: y0, vw: w / s, top: bh / s - WH };
  }
  // prova le disposizioni possibili e tiene quella col campo più grande (a parità, i comandi più grandi)
  function layout() {
    const S = SAFE;
    const top = S.t + HEAD_Y + BTN_H + 10, left = S.l + EDGE, right = W - S.r - EDGE, bottom = H - S.b - EDGE;
    if (!touchUI) { view = fitField(left, top, right, bottom) || view; pads = []; return; }
    let best = null;
    for (const R of [48, 42, 36, 32]) {
      const cy = H - S.b - CTRL_BOTTOM - R;
      const lx = S.l + CTRL_SIDE + R, rx = W - S.r - CTRL_SIDE - R;
      // A: comandi sotto il campo (giù a sinistra, salto a destra)
      const a = fitField(left, top, right, cy - R - GAP);
      // B: comandi ai lati del campo, in basso vicino ai pollici
      const b = fitField(S.l + CTRL_SIDE + 2 * R + GAP, top, W - S.r - CTRL_SIDE - 2 * R - GAP, bottom);
      for (const f of [a, b]) {
        if (!f) continue;
        const score = f.s * 1000 + R;
        if (!best || score > best.score) best = { score, f, pads: [{ id: 'duck', x: lx, y: cy, r: R }, { id: 'jump', x: rx, y: cy, r: R }] };
      }
    }
    if (best) { view = best.f; pads = best.pads; }
  }
  function padAt(px, py) {
    for (const p of pads) if (Math.hypot(px - p.x, py - p.y) <= p.r + 10) return p;
    return null;
  }

  // ── partita ──
  function newRun() {
    dino = { y: 0, vy: 0, air: false, hold: 0, duck: false, legT: 0, dead: false, blink: 0 };
    obstacles = [];
    speed = START_SPEED[level];
    dist = 0; score = 0; flashT = 0; hintT = 4; overT = 0; newBest = false;
    nextGap = speed * 1.4;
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
      if (dino.y <= 0) { dino.y = 0; dino.vy = 0; dino.air = false; sfx.land(); }
    } else if (jumpQueued) {
      jump();
    }
    dino.legT += dt * speed / 40;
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
    jumpHeld = false; duckHeld = false; jumpQueued = false; padPress.clear();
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
      ctx.fillStyle = COL.rockHi;
      ctx.beginPath(); ctx.moveTo(o.x + o.w * 0.42, base - o.h); ctx.lineTo(o.x + o.w * 0.78, base - o.h * 0.86); ctx.lineTo(o.x + o.w * 0.5, base - o.h * 0.55); ctx.closePath(); ctx.fill();
    } else if (o.t === 'plant') {
      for (const s of o.stems) {
        const x = o.x + s.dx;
        fillRR(x, base - s.h, s.w, s.h, s.w / 2, COL.plant);
        fillRR(x + s.w * 0.3, base - s.h + 6, s.w * 0.22, s.h - 12, 3, COL.plantHi);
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
    }
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    if (state === 'menu' || !dino) return;
    const v = view;
    // campo: rettangolo con angoli arrotondati
    ctx.save();
    rr(v.x, v.y, v.w, v.h, 14); ctx.clip();
    ctx.setTransform(v.s * dpr, 0, 0, v.s * dpr, v.x * dpr, (v.y + v.top * v.s) * dpr);
    const vw = v.vw;
    ctx.fillStyle = COL.sky; ctx.fillRect(0, -v.top - 2, vw, WH + v.top + 4);
    ctx.fillStyle = COL.sun; ctx.beginPath(); ctx.arc(vw - 70, 46 - v.top * 0.55, 18, 0, Math.PI * 2); ctx.fill();
    for (const c of clouds) {
      ctx.fillStyle = COL.cloud;
      fillRR(c.x, c.y, c.w, 14, 7, COL.cloud);
      ctx.beginPath(); ctx.arc(c.x + c.w * 0.4, c.y + 2, c.w * 0.18, 0, Math.PI * 2); ctx.fill();
    }
    // colline lontane
    hills(COL.hill, 0.12, 34, 160, 0.012);
    hills(COL.hill2, 0.25, 22, 178, 0.02);
    // terreno
    ctx.fillStyle = COL.ground; ctx.fillRect(0, GY, vw, WH - GY + 2);
    ctx.fillStyle = COL.line; ctx.fillRect(0, GY - 1, vw, 2);
    ctx.fillStyle = COL.pebble;
    for (const p of pebbles) ctx.fillRect(p.x, GY + p.y, p.w, 2);
    for (const o of obstacles) drawObstacle(o);
    drawDino();
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    hud();
    if (hintT > 0 && state === 'playing') {
      // suggerimento nel cielo, in pixel dello schermo, centrato sul campo
      const msg = touchUI ? 'Tap JUMP or the field to jump · DUCK to duck' : 'Space or Up to jump · Down to duck';
      let fs = 16;
      ctx.font = '700 ' + fs + 'px system-ui, sans-serif';
      while (fs > 11 && ctx.measureText(msg).width > v.w - 32) { fs--; ctx.font = '700 ' + fs + 'px system-ui, sans-serif'; }
      ctx.globalAlpha = Math.min(1, hintT);
      ctx.fillStyle = COL.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(msg, v.x + v.w / 2, v.y + Math.max(30, (v.top + 30) * v.s));
      ctx.globalAlpha = 1;
    }
    drawPads();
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
  function hud() {
    const hx = SAFE.l + HEAD_X, cy = SAFE.t + HEAD_Y + BTN_H / 2;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const blink = flashT > 0 && Math.floor(flashT * 8) % 2 === 0;
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillStyle = blink ? COL.muted : COL.text;
    const s = pad5(score);
    ctx.fillText(s, hx, cy);
    const w = ctx.measureText(s).width;
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = COL.muted;
    const room = W - SAFE.r - HEAD_X - BTN_W - 12 - (hx + w + 14);
    const b = 'Best ' + pad5(Math.max(best(), score));
    if (room > ctx.measureText(b).width) ctx.fillText(b, hx + w + 14, cy + 1);
  }
  function drawPads() {
    if (!touchUI || !pads.length || state === 'menu') return;
    for (const p of pads) {
      const on = Array.from(padPress.values()).indexOf(p.id) >= 0;
      ctx.fillStyle = on ? '#6a4af0' : COL.pad;
      ctx.strokeStyle = on ? '#6a4af0' : COL.padBorder; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const fg = on ? '#ffffff' : COL.text;
      ctx.fillStyle = fg;
      const a = p.r * 0.34, up = p.id === 'jump', cy = p.y - p.r * 0.14;
      ctx.beginPath();
      if (up) { ctx.moveTo(p.x, cy - a); ctx.lineTo(p.x + a, cy + a * 0.5); ctx.lineTo(p.x - a, cy + a * 0.5); }
      else { ctx.moveTo(p.x, cy + a * 0.7); ctx.lineTo(p.x + a, cy - a * 0.8); ctx.lineTo(p.x - a, cy - a * 0.8); }
      ctx.closePath(); ctx.fill();
      ctx.font = '800 ' + Math.round(clamp(p.r * 0.27, 10, 13)) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(up ? 'JUMP' : 'DUCK', p.x, p.y + p.r * 0.52);
    }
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
    jumpHeld = false; duckHeld = false; jumpQueued = false; padPress.clear();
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
  canvas.addEventListener('pointerdown', e => {
    audio();
    if (e.pointerType === 'touch' && !touchUI) { touchUI = true; layout(); }
    if (state !== 'playing') return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
    const p = padAt(e.clientX, e.clientY);
    padPress.set(e.pointerId, p ? p.id : 'field');
    syncPads();
  });
  canvas.addEventListener('pointermove', e => {
    if (!padPress.has(e.pointerId) || state !== 'playing') return;
    const cur = padPress.get(e.pointerId);
    if (cur === 'field') return;
    const p = padAt(e.clientX, e.clientY);       // dito trascinato da un pulsante all'altro
    if (p && p.id !== cur) { padPress.set(e.pointerId, p.id); syncPads(); }
  });
  const up = e => { if (padPress.delete(e.pointerId)) syncPads(); };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'], DUCK_KEYS = ['ArrowDown', 'KeyS'];
  document.addEventListener('keydown', e => {
    const onButton = e.target && e.target.tagName === 'BUTTON';
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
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
  for (const b of [btnPause, btnSound]) b.addEventListener('pointerdown', e => e.stopPropagation());

  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('blur', () => { keyJump = false; keyDuck = false; padPress.clear(); if (dino) syncPads(); pause(); });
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
