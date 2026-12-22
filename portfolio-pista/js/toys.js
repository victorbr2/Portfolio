/* Small playable versions of one mechanic per game, drawn with each game's own art.
   Plain canvas, SVG and a few lines of WebGL. No libraries. */
'use strict';
const $ = s => document.querySelector(s);
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turn = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

/* Sizes a canvas to its box and calls frame(ctx, w, h, dt) only while it is on screen.
   With reduced motion nothing moves until wake() is called by the visitor's own input. */
function stage(cv, frame) {
  const ctx = cv.getContext('2d');
  let w = 0, h = 0, seen = false, awake = !CALM, raf = 0, last = 0;
  const paint = dt => { if (w) { ctx.clearRect(0, 0, w, h); frame(ctx, w, h, dt); } };
  const loop = t => { const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; paint(dt); raf = requestAnimationFrame(loop); };
  const sync = () => { cancelAnimationFrame(raf); if (seen && awake) { last = performance.now(); raf = requestAnimationFrame(loop); } else paint(0); };
  new ResizeObserver(() => {
    const k = Math.min(2, devicePixelRatio || 1);
    w = cv.clientWidth; h = cv.clientHeight; cv.width = w * k; cv.height = h * k;
    ctx.setTransform(k, 0, 0, k, 0, 0); paint(0);
  }).observe(cv);
  new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; sync(); }).observe(cv);
  const me = { wake() { if (!awake) { awake = true; sync(); } }, size: () => [w, h], paint: () => paint(0) };
  stages.push(me); return me;
}
/* Images load on their own; every stage repaints once they are in. */
const stages = [];
const art = (dir, names) => Object.fromEntries(names.split(' ').map(n => { const i = new Image(); i.onload = () => stages.forEach(s => s.paint()); i.src = `assets/${dir}/${n}${n.includes('.') ? '' : '.webp'}`; return [n.split('.')[0], i]; }));
const ok = i => i.complete && i.naturalWidth > 0;
const put = (c, i, x, y, w, a = 0) => { if (!ok(i)) return; const h = w * i.naturalHeight / i.naturalWidth; c.save(); c.translate(x, y); if (a) c.rotate(a); c.drawImage(i, -w / 2, -h / 2, w, h); c.restore(); };
const at = (cv, e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const hold = (btn, fn) => { let id = 0; const stop = () => { clearInterval(id); id = 0; };
  btn.addEventListener('pointerdown', () => { fn(); stop(); id = setInterval(fn, 33); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(n => btn.addEventListener(n, stop));
  btn.addEventListener('click', e => { if (e.detail === 0) for (let i = 0; i < 5; i++) fn(); }); };

/* ---------- shelf and clips ---------- */
{
  const cases = [...document.querySelectorAll('.case')];
  const open = c => cases.forEach(x => { const on = x === c, v = x.querySelector('video'); x.classList.toggle('on', on);
    if (on && !CALM) v.play().catch(() => {}); else v.pause(); });
  cases.forEach(c => { c.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') open(c); }); c.addEventListener('focus', () => open(c)); });
  open(cases[0]);
  const loops = document.querySelectorAll('video.loop');
  if (CALM) loops.forEach(v => { v.controls = true; });
  else { const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause()), { threshold: .25 }); loops.forEach(v => io.observe(v)); }
}

/* A mesh that gives where something lands in it, and posts in red and white as the rules ask for. */
function mesh(c, w, h, p, bulge) {
  const g = clamp(w / 46, 15, 27), pt = (x, y) => { let dx = 0, dy = 0; bulge.forEach(b => { const q = Math.hypot(x - b.x, y - b.y), f = Math.exp(-q * q / (b.r * b.r)) * b.f; dx += (x - b.x) * f * .55; dy += (y - b.y) * f * .55 + f * 5; }); return [x + dx, y + dy]; };
  c.strokeStyle = 'rgba(255,255,255,.34)'; c.lineWidth = 1.4; c.beginPath();
  for (let x = p; x <= w - p + 1; x += g) for (let y = 0, f = 1; y <= h + g; y += g / 2, f = 0) c[f ? 'moveTo' : 'lineTo'](...pt(x, y));
  for (let y = p; y <= h + g; y += g) for (let x = p, f = 1; x <= w - p + g; x += g / 2, f = 0) c[f ? 'moveTo' : 'lineTo'](...pt(x, y));
  c.stroke();
}
function posts(c, w, h, p, far) {
  const s = p * 4.2, bar = (x, y, bw, bh, v) => { c.save(); c.beginPath(); c.rect(x, y, bw, bh); c.clip(); c.fillStyle = '#fbf7ea'; c.fillRect(x, y, bw, bh); c.fillStyle = '#d23a24'; for (let k = s; k < (v ? bh : bw); k += s * 2) v ? c.fillRect(x, y + k, bw, s) : c.fillRect(x + k, y, s, bh); c.fillStyle = 'rgba(13,26,58,.22)'; v ? c.fillRect(x + bw * .66, y, bw * .34, bh) : c.fillRect(x, y + bh * .66, bw, bh * .34); c.restore(); };
  bar(0, far ? h - p : 0, w, p, 0); bar(0, 0, p, h, 1); bar(w - p, 0, p, h, 1);
}

/* ---------- the goal: save what the games throw at it ---------- */
{
  const cv = $('#goal'), tally = $('#tally');
  const O = art('orbital', 'scout tank earth'), P = art('potion', 'potion_common potion_rare potion_legendary'), B = art('bugzonia', 'termite-1 ant-2'), E = art('egypt', 'units');
  const alien = { sheet: E.units };
  const KIT = [[O.scout, 1, 1], [P.potion_common, 1.45], [alien, 1.9], [B['termite-1'], 1.5], [O.tank, 1.05, 1], [P.potion_legendary, 1.5], [B['ant-2'], 1.25], [O.earth, 1.1], [P.potion_rare, 1.45]];
  let shots = [], bulge = [], wait = 1.8, n = 0, saved = 0, missed = 0, run = 0, best = 0, mine = false, hit = 0, clock = 0, aim = null, me = null, touch = false, seen = 0, W = 0, H = 0;
  const post = () => clamp(W * .016, 9, 20), size = () => clamp(Math.min(H * .3, W * .15), 50, 124), pose = (c, kit, x, y, s, a) => { const [i, k, disc] = kit; if (disc) { c.fillStyle = '#fbf7ea'; c.strokeStyle = '#0d1a3a'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, s * k * .58, 0, TAU); c.fill(); c.stroke(); } if (i.sheet) { if (!ok(i.sheet)) return; c.save(); c.translate(x, y); c.rotate(a * .4); c.drawImage(i.sheet, 0, 0, 128, 128, -s * k / 2, -s * k * .56, s * k, s * k); c.restore(); } else put(c, i, x, y, s * k * (ok(i) && i.naturalHeight > i.naturalWidth ? i.naturalWidth / i.naturalHeight : 1), a); };
  function glove(c, x, y, s, m, open) { // one keeper glove, mirrored for the other hand
    c.save(); c.translate(x, y); c.scale(m * s / 100, s / 100); c.rotate(-.16 + open * -.12); c.lineJoin = c.lineCap = 'round';
    const shape = () => { c.beginPath(); c.roundRect(-27, -14, 54, 50, 15); c.roundRect(-28, -52, 13, 50, 7); c.roundRect(-14, -61, 13, 58, 7); c.roundRect(1, -59, 13, 56, 7); c.roundRect(15, -49, 13, 47, 7); };
    const thumb = () => { c.save(); c.translate(-24, 14); c.rotate(-.95 - open * .2); c.beginPath(); c.roundRect(-7, -40, 15, 44, 8); c.restore(); };
    c.strokeStyle = '#0d1a3a'; c.lineWidth = 9; shape(); c.stroke(); thumb(); c.stroke(); c.beginPath(); c.roundRect(-22, 32, 44, 26, 6); c.stroke();
    c.fillStyle = '#e8f24a'; shape(); c.fill(); thumb(); c.fill(); c.fillStyle = '#fbf7ea'; c.beginPath(); c.roundRect(-22, 34, 44, 24, 5); c.fill(); c.fillStyle = '#d23a24'; c.fillRect(-22, 41, 44, 8);
    c.fillStyle = 'rgba(13,26,58,.17)'; c.beginPath(); c.roundRect(-19, -7, 38, 34, 11); c.fill(); c.restore(); }
  const st = stage(cv, (c, w, h, dt) => {
    W = w; H = h; clock += dt; const p = post(), s = size(), reach = Math.max(58, s * .82); me = me || [w / 2, h * .9]; aim = aim || [...me];
    if (dt) {
      if ((wait -= dt) < 0 && shots.length < 4) { const x = p + s * .6 + Math.random() * (w - 2 * p - s * 1.2), y = p + s * .55 + Math.random() * (h - p - s * 1.05); shots.push({ kit: KIT[n++ % KIT.length], x, y, fx: clamp(x + (Math.random() - .5) * w * .7, 0, w), t: 0, a: Math.random() * TAU, v: (Math.random() - .5) * 7, s: 0 }); wait = Math.max(.62, 1.5 - run * .045); }
      if (mine && touch && clock - seen > 3.5) leave();
      if (!mine) { const f = shots.find(q => !q.s); if (f) aim = [f.x + Math.sin(f.fx) * 12, f.y]; }
      const k = 1 - Math.exp(-dt * (mine ? 15 : 5)); me[0] += (aim[0] - me[0]) * k; me[1] += (aim[1] - me[1]) * k; me[0] = clamp(me[0], p + s * .5, w - p - s * .5); me[1] = clamp(me[1], p + s * .4, h - s * .35); hit = Math.max(0, hit - dt * 4);
      shots.forEach(q => { q.a += q.v * dt;
        if (!q.s) { q.t += dt / 1.15; if (q.t >= 1) { if (Math.hypot(q.x - me[0], touch ? 0 : (q.y - me[1]) * .92) < reach) { q.s = 1; q.vx = (q.x - me[0]) * 6 + (Math.random() - .5) * 240; q.vy = -330; hit = 1; if (mine) { saved++; run++; best = Math.max(best, run); } } else { q.s = 2; q.vx = 0; q.vy = 0; q.d = .16; bulge.push({ x: q.x, y: q.y, f: 1, r: s * .75 }); if (mine) { missed++; run = 0; } }
            if (mine) tally.textContent = `${saved} saved, ${missed} let in` + (best > 2 ? `. Best run: ${best}` : ''); } }
        else { if (q.d > 0) q.d -= dt; else { q.vy += 1500 * dt; q.x += q.vx * dt; q.y += q.vy * dt; } if (q.s === 2 && q.y > h - s * .3) { q.y = h - s * .3; q.vy = 0; q.v *= .9; q.end = (q.end || 0) + dt; } } });
      shots = shots.filter(q => q.y < h + s && !(q.end > .7)); bulge.forEach(b => { b.f *= Math.exp(-dt * 5); }); bulge = bulge.filter(b => b.f > .02);
    }
    shots.filter(q => q.s === 2).forEach(q => { c.globalAlpha = q.end ? 1 - q.end / .7 : 1; pose(c, q.kit, q.x, q.y, s * .72, q.a); c.globalAlpha = 1; });
    mesh(c, w, h, p, bulge); posts(c, w, h, p);
    shots.filter(q => !q.s).forEach(q => { c.beginPath(); c.arc(q.x, q.y, s * (.46 + (1 - q.t) * .5), 0, TAU); c.globalAlpha = .6 + q.t * .4; c.strokeStyle = '#0d1a3a'; c.lineWidth = 9; c.stroke(); c.strokeStyle = '#e8f24a'; c.lineWidth = 4; c.stroke(); c.globalAlpha = 1; });
    const g = s * (1 + hit * .1); glove(c, me[0] - g * .36, me[1], g, 1, hit); glove(c, me[0] + g * .36, me[1], g, -1, hit);
    shots.filter(q => q.s !== 2).forEach(q => { if (q.s) return pose(c, q.kit, q.x, q.y, s * .8, q.a); const t = q.t, e = 1 - (1 - t) ** 1.7, y0 = h + s; pose(c, q.kit, q.fx + (q.x - q.fx) * e, y0 + (q.y - y0) * e - Math.sin(t * Math.PI) * h * .1, s * (2.1 - 1.32 * e), q.a); });
  });
  const take = (x, y) => { if (!mine) { mine = true; shots = shots.filter(q => q.t < .3); } aim = [x, y]; seen = clock; st.wake(); };
  function leave() { if (!mine) return; mine = false; run = 0; shots = shots.filter(q => q.s); wait = 1; } // nobody loses points while reading something else
  ['pointermove', 'pointerdown'].forEach(n => cv.addEventListener(n, e => { touch = e.pointerType === 'touch'; take(...at(cv, e)); }));
  cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && document.activeElement !== cv) leave(); });
  const keys = {}; let kd = 0; const drive = () => { if (!aim) return; aim = [clamp(aim[0] + ((keys.ArrowRight || 0) - (keys.ArrowLeft || 0)) * 15, 0, W), clamp(aim[1] + ((keys.ArrowDown || 0) - (keys.ArrowUp || 0)) * 15, 0, H)]; };
  cv.addEventListener('keydown', e => { if (!e.key.startsWith('Arrow')) return; e.preventDefault(); keys[e.key] = 1; touch = false; take(...(aim || [W / 2, H / 2])); if (!kd) kd = setInterval(drive, 16); });
  const up = () => { Object.keys(keys).forEach(k => { keys[k] = 0; }); clearInterval(kd); kd = 0; }; cv.addEventListener('keyup', e => { keys[e.key] = 0; if (!Object.values(keys).some(Boolean)) up(); }); cv.addEventListener('blur', () => { up(); leave(); });
}

/* ---------- the far goal: the visitor's turn to shoot ---------- */
{
  const ball = $('#ball'), cv = $('#far'), call = $('#call'), mail = call.nextElementSibling; let bulge = [], busy = false, side = 1;
  const st = stage(cv, (c, w, h, dt) => { bulge.forEach(b => { b.f *= Math.exp(-dt * 3.2); }); bulge = bulge.filter(b => b.f > .02); mesh(c, w, h, 11, bulge); posts(c, w, h, 11, true); });
  ball.addEventListener('click', () => { if (busy) return; busy = true; st.wake(); const r = cv.getBoundingClientRect(), b = ball.getBoundingClientRect(); side = -side; const x = r.width * (.5 + side * (.12 + Math.random() * .24)), y = r.height * .46, dx = r.left + x - b.left - b.width / 2, dy = r.top + y - b.top - b.height / 2;
    const done = () => { call.textContent = 'Goal. Now send me the pass:'; mail.classList.add('goalin'); busy = false; };
    if (CALM) return done(); setTimeout(() => { bulge.push({ x, y, f: 1, r: 62 }); }, 430);
    ball.animate([{ transform: 'none' }, { transform: `translate(${dx}px,${dy}px) scale(.62) rotate(${side * 540}deg)`, offset: .2, easing: 'ease-out' }, { transform: `translate(${dx}px,${dy + 26}px) scale(.62) rotate(${side * 600}deg)`, offset: .72 }, { transform: `translate(${dx}px,${dy + 26}px) scale(0)`, offset: .82 }, { transform: 'scale(0)', offset: .83 }, { transform: 'none' }], { duration: 2200, easing: 'cubic-bezier(.3,.1,.5,1)' }).onfinish = done; });
}

/* ---------- Orbital Gambit: turn rings of satellites to face the wave ---------- */
{
  const cv = $('#rings'), say = $('#og-say'), list = $('#og-list');
  const A = art('orbital', 'earth mars neptune scout bolide tank splitter laser missile cryo tesla frame');
  const rings = [{ name: 'Outer ring', r: .7, a: 3, k: ['laser', 'tesla', 'missile', 'tesla', 'laser'] }, { name: 'Middle ring', r: .51, a: 1, k: ['cryo', 'laser', 'laser', 'cryo'] }, { name: 'Inner ring', r: .33, a: -1, k: ['laser', 'missile', 'laser'] }];
  const GUN = { laser: { cd: .55, range: .36, hit: 1, c: '#3fe0ff' }, cryo: { cd: .8, range: .34, hit: .5, c: '#a9d8ff' }, missile: { cd: 1.5, range: .42, hit: 2, c: '#ffb23d' }, tesla: { cd: 1.1, range: .32, hit: 1, c: '#b98cff' } };
  const FOE = { scout: { hp: 2, v: .078, s: .075, c: '#ff4d4d' }, bolide: { hp: 1, v: .13, s: .07, c: '#ff3dc8' }, splitter: { hp: 4, v: .06, s: .09, c: '#ff8a2a' }, tank: { hp: 7, v: .042, s: .11, c: '#ff8a2a' } };
  const PLANETS = ['Earth', 'Mars', 'Neptune'], HP = 10, step = .42;
  let foes = [], shots = [], pops = [], wave = 0, hp = HP, sel = 0, mine = false, drag = null, wait = .6, dirs = [], clock = 0;
  const planet = () => PLANETS[Math.floor(Math.max(0, wave - 1) / 3) % 3];
  const hud = () => { $('#og-planet').textContent = planet(); $('#og-wave').textContent = 'Wave ' + Math.max(1, wave); $('#og-hp').textContent = `${Math.max(0, hp)} / ${HP}`; $('#og-bar').style.width = Math.max(0, hp) * 100 / HP + '%'; };
  const btns = rings.map((g, i) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `${g.name}<span>${g.k.map(k => `<img src="assets/orbital/${k}.webp" alt="">`).join('')}</span>`; b.addEventListener('click', () => { take(); pick(i); }); list.append(b); return b; });
  function pick(i) { sel = i; btns.forEach((b, j) => b.setAttribute('aria-pressed', j === i)); st && st.paint(); }
  function next() {
    wave++; dirs = [Math.random() * TAU]; if (wave > 3) dirs.push(dirs[0] + 1.6 + Math.random() * 2.6);
    const n = 6 + Math.min(16, wave * 2);
    for (let i = 0; i < n; i++) { const k = i % 6 === 5 ? 'tank' : wave > 1 && i % 5 === 3 ? 'splitter' : wave > 2 && i % 4 === 2 ? 'bolide' : 'scout'; foes.push({ k, ...FOE[k], a: dirs[i % dirs.length] + (Math.random() - .5) * .7, d: 1.06 + i * .05, slow: 0 }); }
    hud();
  }
  const near = (x, y, r, not) => { let b = null, bd = r; for (const f of foes) { if (f.hp <= 0 || f.d > 1 || (not && not.includes(f))) continue; const q = Math.hypot(Math.cos(f.a) * f.d - x, Math.sin(f.a) * f.d - y); if (q < bd) { bd = q; b = f; } } return b; };
  const hurt = (f, n) => { if (f.hp <= 0) return; f.hp -= n; if (f.hp <= 0) pops.push({ a: f.a, d: f.d, t: 0, c: f.c, r: 60 }); };
  function fire(k, a, r) {
    const g = GUN[k], x = Math.cos(a) * r, y = Math.sin(a) * r, f = near(x, y, g.range); if (!f) return 0;
    shots.push({ a, d: r, fa: f.a, fd: f.d, t: 0, c: g.c, k }); hurt(f, g.hit);
    if (k === 'cryo') f.slow = 1.6;
    if (k === 'missile') { pops.push({ a: f.a, d: f.d, t: 0, c: g.c, r: 110 }); foes.forEach(o => { if (o !== f && Math.hypot(Math.cos(o.a) * o.d - Math.cos(f.a) * f.d, Math.sin(o.a) * o.d - Math.sin(f.a) * f.d) < .13) hurt(o, 1); }); }
    if (k === 'tesla') { const seen = [f]; let p = f; for (let i = 0; i < 2; i++) { const n = near(Math.cos(p.a) * p.d, Math.sin(p.a) * p.d, .24, seen); if (!n) break; shots.push({ a: p.a, d: p.d, fa: n.a, fd: n.d, t: 0, c: g.c, k }); hurt(n, g.hit); seen.push(n); p = n; } }
    return g.cd;
  }
  const st = stage(cv, (c, w, h, dt) => {
    const R = Math.min(w, h) / 2 - 10, X = w / 2, Y = h / 2, P = (a, d) => [X + Math.cos(a) * d * R, Y + Math.sin(a) * d * R];
    clock += dt;
    if (dt) {
      if (!foes.length && (wait -= dt) < 0) { if (hp <= 0) { hp = HP; wave = 0; } next(); wait = 1.6; }
      if (!mine && foes.length) { const f = foes.reduce((m, x) => x.d < m.d ? x : m); rings.forEach((g, i) => { g.a += clamp(turn(g.a, f.a), -1, 1) * dt * (.9 + i * .3); }); }
      foes.forEach(f => { f.slow = Math.max(0, f.slow - dt); f.d -= dt * f.v * (f.slow ? .45 : 1); if (f.d < .15 && f.hp > 0) { f.hp = 0; hp--; pops.push({ a: f.a, d: .15, t: 0, c: '#ff4d6a', r: 90 }); hud(); } });
      if (hp <= 0 && foes.length) { foes = []; wait = 2.8; if (mine) say.textContent = `The planet fell on wave ${wave}. It starts again in a moment.`; }
      rings.forEach(g => { g.cd = g.cd || g.k.map(() => Math.random()); g.k.forEach((k, i) => { if ((g.cd[i] -= dt) <= 0) g.cd[i] = fire(k, g.a + (i - (g.k.length - 1) / 2) * step, g.r) || .08; }); });
      foes = foes.filter(f => f.hp > 0);
      [shots, pops].forEach(l => l.forEach(s => { s.t += dt; })); shots = shots.filter(s => s.t < .18); pops = pops.filter(s => s.t < .45);
    }
    c.lineCap = 'round';
    for (let i = 0; i < 90; i++) { const q = (i * 97.13) % 100 / 100, z = (i * 53.7) % 100 / 100; c.fillStyle = `rgba(200,220,255,${.12 + (i % 5) * .09})`; c.fillRect(q * w, z * h, 1.5, 1.5); }
    if (foes.length) dirs.forEach(a => { c.strokeStyle = `rgba(255,77,106,${.55 + .35 * Math.sin(clock * 6)})`; c.lineWidth = 4; c.beginPath(); c.arc(X, Y, R + 3, a - .36, a + .36); c.stroke(); });
    rings.forEach((g, i) => {
      const on = i === sel && mine; c.strokeStyle = on ? '#3fe0ff' : 'rgba(80,130,180,.55)'; c.lineWidth = on ? 2.5 : 1.2; c.beginPath(); c.arc(X, Y, g.r * R, 0, TAU); c.stroke();
      const s = Math.max(29, .14 * R);
      g.k.forEach((k, j) => { const a = g.a + (j - (g.k.length - 1) / 2) * step, [x, y] = P(a, g.r); put(c, A.frame, x, y, s * 1.12, a - Math.PI / 2); put(c, A[k], x, y, s, a + Math.PI / 2); });
    });
    put(c, A[planet().toLowerCase()], X, Y, .3 * R);
    foes.forEach(f => { if (f.d > 1.02) return; const [x, y] = P(f.a, f.d); put(c, A[f.k], x, y, Math.max(21, f.s * R * 1.35), f.a - Math.PI / 2); if (f.slow) { c.strokeStyle = '#a9d8ff'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, f.s * R * .7, 0, TAU); c.stroke(); } });
    c.globalCompositeOperation = 'lighter';
    shots.forEach(s => { const a = P(s.a, s.d), b = P(s.fa, s.fd), q = 1 - s.t / .18; c.strokeStyle = s.c; [8, 2.4].forEach((l, i) => { c.lineWidth = l; c.globalAlpha = q * (i ? 1 : .35); c.beginPath(); c.moveTo(...a); if (s.k === 'tesla') for (let n = 1; n < 5; n++) c.lineTo(a[0] + (b[0] - a[0]) * n / 5 + Math.sin(n * 9 + clock * 60) * 6, a[1] + (b[1] - a[1]) * n / 5 + Math.cos(n * 7 + clock * 60) * 6); c.lineTo(...b); c.stroke(); }); });
    pops.forEach(s => { const [x, y] = P(s.a, s.d); c.globalAlpha = 1 - s.t / .45; c.strokeStyle = s.c; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 5 + s.t * s.r, 0, TAU); c.stroke(); });
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  });
  function take() { if (!mine) { mine = true; foes = []; shots = []; hp = HP; wave = 0; wait = .8; hud(); pick(sel); say.textContent = 'The red arc shows where they come from. Turn your rings to meet them.'; } st.wake(); }
  const polar = e => { const [x, y] = at(cv, e), [w, h] = st.size(), R = Math.min(w, h) / 2 - 10; return [Math.atan2(y - h / 2, x - w / 2), Math.hypot(x - w / 2, y - h / 2) / R]; };
  // on a phone, a finger outside the rings scrolls the page as usual
  cv.addEventListener('touchstart', e => { const t = e.touches[0]; if (polar(t)[1] < .85) e.preventDefault(); }, { passive: false }); cv.style.touchAction = 'pan-y';
  cv.addEventListener('pointerdown', e => { const [a, d] = polar(e); if (d > 1.05) return; take(); pick(d < .42 ? 2 : d < .6 ? 1 : 0); drag = a; try { cv.setPointerCapture(e.pointerId); } catch (_) {} });
  cv.addEventListener('pointermove', e => { if (drag === null) return; const [a] = polar(e); rings[sel].a += turn(drag, a); drag = a; });
  ['pointerup', 'pointercancel'].forEach(n => cv.addEventListener(n, () => { drag = null; }));
  const spin = d => { take(); rings[sel].a += d; };
  hold($('#og-l'), () => spin(-.075)); hold($('#og-r'), () => spin(.075));
  cv.addEventListener('keydown', e => { const k = { ArrowLeft: () => spin(-.14), ArrowRight: () => spin(.14), q: () => spin(-.14), e: () => spin(.14), ArrowUp: () => { take(); pick(Math.max(0, sel - 1)); }, ArrowDown: () => { take(); pick(Math.min(2, sel + 1)); }, 1: () => { take(); pick(0); }, 2: () => { take(); pick(1); }, 3: () => { take(); pick(2); } }[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (k) { e.preventDefault(); k(); } });
  btns.forEach(b => b.setAttribute('aria-pressed', false)); hud();
}

/* ---------- Egypt Commander: lay the road the aliens walk ---------- */
{
  const cv = $('#road'), pc = $('#piece').getContext('2d'), say = $('#ec-say'), N = 7;
  const A = art('egypt', 'base units I0 I1 I2 I3 L0 L1 L2 L3 T0 T1 T2 T3');
  const D = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]]; // dx, dy, own side, facing side
  // road openings of each model as it comes out of the game: 1 north, 2 east, 4 south, 8 west
  const KIND = { I: 5, L: 9, T: 7 }, rot = (m, r) => { for (r = r & 3; r > 0; r--) m = ((m << 1) | (m >> 3)) & 15; return m; };
  const GATES = [[3, 2, 1], [3, 4, 4]], AT = 146.67; // sprite pixels across one tile
  let tiles, kind, r, hover, cursor = 0, aliens = [], best = 0, done, clock = 0, puffs = [];
  const key = (x, y) => y * N + x, inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N, tile = (x, y) => inside(x, y) ? tiles.get(key(x, y)) : null;
  function fits(x, y, m) { if (!inside(x, y) || tiles.has(key(x, y))) return false; let link = false;
    for (const [dx, dy, s, o] of D) { const t = tile(x + dx, y + dy); if (!t) continue; if (!!(m & s) !== !!(t.m & o)) return false; if (m & s) link = true; } return link; }
  const turnFor = (x, y) => { for (let i = 0; i < 4; i++) if (fits(x, y, rot(KIND[kind], r + i))) return r + i; return -1; };
  const spots = () => { const l = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (turnFor(x, y) >= 0) l.push([x, y]); return l; };
  function walk([gx, gy, gm]) { // longest road from this gate, listed from its far end to the pyramid
    const from = new Map([[key(gx, gy), null]]), q = [[gx, gy, 0]]; let far = q[0];
    while (q.length) { const c = q.shift(), [x, y, d] = c; if (d > far[2]) far = c; const m = d ? tile(x, y).m : gm;
      for (const [dx, dy, s, o] of D) { const X = x + dx, Y = y + dy, t = tile(X, Y); if (!(m & s) || !t || t.base || !(t.m & o) || from.has(key(X, Y))) continue; from.set(key(X, Y), [x, y]); q.push([X, Y, d + 1]); } }
    if (!far[2]) return null; const path = []; for (let p = far; p; p = from.get(key(p[0], p[1]))) path.push([p[0] + .5, p[1] + .5]);
    const m = tile(far[0], far[1]).m; for (const [dx, dy, s] of D) if (m & s && !tile(far[0] + dx, far[1] + dy)) { path.unshift([far[0] + .5 + dx * .5, far[1] + .5 + dy * .5]); break; }
    const e = path[path.length - 1]; e[1] += gm === 1 ? -.35 : .35; return { path, n: far[2] }; }
  function deal() { const bag = ['I', 'L', 'T', 'L', 'I'].sort(() => Math.random() - .5); done = true;
    for (const k of bag) { kind = k; r = Math.floor(Math.random() * 4); if (spots().length) { done = false; break; } } cursor = 0; hover = null; next(); }
  function next() { pc.clearRect(0, 0, 240, 170); if (!done) piece(pc, 120, 82, 112, kind, r, 1); }
  function send() { aliens = []; let n = 0; GATES.forEach(g => { const w = walk(g); if (!w) return; n = Math.max(n, w.n); for (let i = 0; i < 3; i++) aliens.push({ p: w.path, t: -i * .7 - Math.random() * .2, k: i === 1 ? 1 : 0 }); }); return n; }
  function reset() { tiles = new Map(); for (let y = 2; y < 5; y++) for (let x = 2; x < 5; x++) tiles.set(key(x, y), { m: 0, base: true }); GATES.forEach(([x, y, m]) => { tiles.get(key(x, y)).m = m; }); aliens = []; puffs = []; deal(); }
  function place(x, y) { if (done) return; const t = turnFor(x, y); if (t < 0) return; tiles.set(key(x, y), { m: rot(KIND[kind], t), k: kind, r: t & 3, z: CALM ? 1 : 0 }); deal(); const n = send(); best = Math.max(best, n);
    say.textContent = done ? `No room left. The aliens walk ${n} tiles, and your best is ${best}.` : `The longest walk to the pyramid is ${n} tile${n === 1 ? '' : 's'}. Your best is ${best}.`; st.wake(); st.paint(); }
  const piece = (c, x, y, hw, k, q, a) => { const i = A[k + (q & 3)], z = 2 * hw / AT; if (!ok(i)) return; c.globalAlpha = a; c.drawImage(i, x - i.naturalWidth * z / 2, y - i.naturalHeight * z / 2, i.naturalWidth * z, i.naturalHeight * z); c.globalAlpha = 1; };
  let view = [0, 0, 1];
  const iso = (x, y) => [view[0] + (x - y) * view[2], view[1] + (x + y) * view[2] / 2];
  const unit = (c, x, y, row, dir, hop = 0) => { if (!ok(A.units)) return; const [X, Y] = iso(x, y), s = view[2] * .98; c.fillStyle = 'rgba(74,30,36,.25)'; c.beginPath(); c.ellipse(X, Y - view[2] * .1, s * .17, s * .085, 0, 0, TAU); c.fill(); c.drawImage(A.units, dir * 128, row * 128, 128, 128, X - s / 2, Y - s * .84 - hop, s, s); };
  const st = stage(cv, (c, w, h, dt) => {
    clock += dt; const side = w > 900, legal = done ? [] : spots(); let a = 9, b = -9, t = 99, u = -9;
    [...[...tiles.keys()].map(k => [k % N, Math.floor(k / N)]), ...legal].forEach(([x, y]) => { a = Math.min(a, x - y - 1); b = Math.max(b, x - y + 1); t = Math.min(t, x + y); u = Math.max(u, x + y + 2); });
    const hw = Math.max(1, Math.min((w - (side ? 440 : 14)) / (b - a), (h - 34) / ((u - t) / 2 + .7), 128)), want = [w / 2 - (side ? 30 : 0) - (a + b) / 2 * hw, h / 2 + hw * .12 - (t + u) / 4 * hw, hw], ease = dt && view[2] > 1 ? 1 - Math.exp(-dt * 5) : 1; view = view.map((v, i) => v + (want[i] - v) * ease); // the camera backs off as the road grows
    const hit = p => p && legal.some(s => s[0] === p[0] && s[1] === p[1]), pick = hit(hover) ? hover : document.activeElement === cv && legal.length ? legal[cursor % legal.length] : null;
    const cell = (x, y) => { const t = tile(x, y), [X, Y] = iso(x + .5, y + .5), hw = view[2];
      if (t) { if (t.base) return; t.z = Math.min(1, t.z + dt * 4); piece(c, X, Y - (1 - t.z) * 40, hw, t.k, t.r, t.z); return; }
      if (!legal.some(s => s[0] === x && s[1] === y)) return;
      if (pick && pick[0] === x && pick[1] === y) { piece(c, X, Y - 6 - 3 * Math.sin(clock * 5), hw, kind, turnFor(x, y), .85); return; }
      c.beginPath(); [[.07, .07], [.93, .07], [.93, .93], [.07, .93]].forEach(k => c.lineTo(...iso(x + k[0], y + k[1]))); c.closePath(); c.fillStyle = `rgba(255,243,222,${.3 + .13 * Math.sin(clock * 3.5)})`; c.fill(); c.strokeStyle = '#fff3de'; c.lineWidth = 2; c.stroke(); };
    const each = back => { for (let q = 0; q < N * 2 - 1; q++) for (let x = 0; x < N; x++) { const y = q - x; if (inside(x, y) && (x < 2 || y < 2) === back) cell(x, y); } };
    aliens.forEach(a => { a.t += dt * 1.1; if (a.t >= a.p.length - 1) { const e = a.p[a.p.length - 1]; puffs.push({ x: e[0], y: e[1], t: 0 }); a.t = -1.2; } });
    const walkers = back => aliens.map(a => { if (a.t < 0) return null; const i = Math.floor(a.t), f = a.t - i, p = a.p[i], q = a.p[i + 1], dx = q[0] - p[0], dy = q[1] - p[1]; return { x: p[0] + dx * f, y: p[1] + dy * f, k: a.k, d: dy > 0 ? 0 : dx > 0 ? 1 : dy < 0 ? 2 : 3, h: Math.abs(Math.sin(a.t * 9)) * view[2] * .05 }; }).filter(a => a && (a.y < 2.5 && a.x < 5) === back).sort((a, b) => a.x + a.y - b.x - b.y).forEach(a => unit(c, a.x, a.y, a.k, a.d, a.h));
    each(true); walkers(true); unit(c, 3.28, 2.16, 2, 2); unit(c, 3.72, 2.16, 3, 2);
    if (ok(A.base)) { const [X, Y] = iso(3.5, 3.5), z = 2 * view[2] / AT, i = A.base; c.drawImage(i, X - i.naturalWidth * z / 2, Y - i.naturalHeight * z / 2, i.naturalWidth * z, i.naturalHeight * z); }
    each(false); unit(c, 3.28, 4.8, 3, 0); unit(c, 3.72, 4.8, 2, 0); walkers(false);
    puffs.forEach(p => { p.t += dt; const [X, Y] = iso(p.x, p.y); c.globalAlpha = Math.max(0, 1 - p.t / .4); c.strokeStyle = '#fff3de'; c.lineWidth = 4; c.beginPath(); c.arc(X, Y - hw * .3, hw * (.1 + p.t * .7), 0, TAU); c.stroke(); c.globalAlpha = 1; }); puffs = puffs.filter(p => p.t < .4);
  });
  const cell = e => { const [x, y] = at(cv, e), a = (x - view[0]) / view[2], b = (y - view[1]) / view[2] * 2, p = [Math.floor((a + b) / 2), Math.floor((b - a) / 2)]; if (done || turnFor(...p) >= 0) return p;
    let n = p, d = 46; spots().forEach(s => { const [X, Y] = iso(s[0] + .5, s[1] + .5), q = Math.hypot(X - x, Y - y); if (q < d) { d = q; n = s; } }); return n; }; // a near miss still counts, for fingers
  cv.addEventListener('pointermove', e => { hover = cell(e); if (CALM) st.paint(); }); cv.addEventListener('pointerleave', () => { hover = null; });
  cv.addEventListener('click', e => { const p = cell(e); hover = null; place(...p); });
  const spin = () => { r = (r + 1) & 3; next(); st.paint(); };
  $('#ec-rot').addEventListener('click', spin);
  $('#ec-new').addEventListener('click', () => { reset(); best = 0; say.textContent = 'Place the piece on a marked spot. Make the road to the pyramid as long as you can.'; st.paint(); });
  cv.addEventListener('keydown', e => { const l = spots(); if (!l.length) return; if (e.key.startsWith('Arrow')) { cursor = (cursor + (/Right|Down/.test(e.key) ? 1 : l.length - 1)) % l.length; hover = null; } else if (e.key === 'Enter') place(...l[cursor % l.length]); else if (e.key.toLowerCase() === 'r') spin(); else return; e.preventDefault(); st.paint(); });
  ['focus', 'blur'].forEach(n => cv.addEventListener(n, () => st.paint()));
  stages.push({ paint: () => next() }); reset();
  // opens with a short road already laid, so the idea is visible before anyone touches it
  [[3, 5, 'I', 0], [3, 6, 'L', 0], [2, 6, 'T', 3], [3, 1, 'T', 1], [4, 1, 'I', 1], [5, 1, 'L', 3]].forEach(([x, y, k, q]) => { const m = rot(KIND[k], q); if (fits(x, y, m)) tiles.set(key(x, y), { m, k, r: q, z: 1 }); });
  deal(); best = send();
}

/* ---------- Solar Drive: planets to scale beside Earth ---------- */
{
  // equatorial radius in km and mean distance from the Sun in million km, NASA planetary fact sheet
  const PL = [['Mercury', 2440.5, 57.9], ['Venus', 6051.8, 108.2], ['Earth', 6378.1, 149.6], ['Mars', 3396.2, 228], ['Jupiter', 71492, 778.5], ['Saturn', 60268, 1432], ['Uranus', 25559, 2867], ['Neptune', 24764, 4515]]
    .map(([name, r, d]) => ({ name, r, d, id: name.toLowerCase() })), E = PL[2];
  const A = art('solar', 'mercury venus earth mars jupiter saturn uranus neptune ring ship');
  const cv = $('#solar'), nav = $('#sd-nav'), dust = Array.from({ length: 190 }, () => [Math.random(), Math.random(), .3 + Math.random() * .7]); let cur = 5, prev = 5, t = 1, clock = 0;
  const fmt = n => n.toLocaleString('en-US');
  function card() { const p = PL[cur], s = p.d * 1e6 / 299792.458, m = Math.floor(s / 60), k = p.r / E.r; $('#sd-name').textContent = p.name; $('#sd-r').textContent = fmt(p.r) + ' km'; $('#sd-e').textContent = p === E ? 'the same' : k.toFixed(k < 2 ? 2 : 1) + ' times'; $('#sd-d').textContent = fmt(p.d) + ' million km'; $('#sd-l').textContent = m > 59 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min ${Math.round(s % 60)} s`;
    [...nav.children].forEach((b, i) => b.setAttribute('aria-pressed', i === cur)); }

  /* one small shader wraps the game's planet textures around a sphere, with Saturn's rings */
  const G = (() => {
    const el = document.createElement('canvas'), gl = el.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false }); if (!gl) return null; el.width = el.height = 1400;
    const sh = (k, s) => { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); return o; }, pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;uniform float k;varying vec2 p;void main(){p=a*k;gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `precision highp float;varying vec2 p;uniform sampler2D m,g;uniform float s,px,ring;uniform vec2 tl;const vec3 L=vec3(-.62,.42,.66);
      void main(){float cx=cos(tl.x),sx=sin(tl.x),cz=cos(tl.y),sz=sin(tl.y);float rr=dot(p,p);vec4 o=vec4(0.);float z=sqrt(max(0.,1.-rr));
      if(rr<1.){vec3 n=vec3(p,z);float d=dot(n,L);vec3 q=vec3(cz*n.x+sz*n.y,-sz*n.x+cz*n.y,n.z);q=vec3(q.x,cx*q.y+sx*q.z,-sx*q.y+cx*q.z);
      vec2 uv=vec2(fract(atan(q.x,q.z)/6.28318+.5+s),.5-asin(clamp(q.y,-1.,1.))/3.14159);vec3 c=texture2D(m,uv).rgb*mix(.04,1.,smoothstep(-.18,.62,d));o=vec4(c,1.)*clamp((1.-sqrt(rr))/px,0.,1.);}
      if(ring>.5){vec3 N=vec3(-sz*cx,cz*cx,sx);float rz=-(p.x*N.x+p.y*N.y)/N.z;vec3 P=vec3(p,rz);float R=length(P);
      if(R>1.24&&R<2.27&&(rr>=1.||rz>z)){vec4 t=texture2D(g,vec2((R-1.24)/1.03,.5));float b=dot(P,L);float dk=(b<0.&&length(P-L*b)<1.)?.12:1.;float a=smoothstep(.12,.8,t.a)*.95;o=mix(o,vec4(t.rgb*dk*1.05,1.),a);}}
      gl_FragColor=o;}`));
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null; gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
    const U = n => gl.getUniformLocation(pr, n), u = { k: U('k'), m: U('m'), g: U('g'), s: U('s'), px: U('px'), ring: U('ring'), tl: U('tl') }, tex = {};
    const load = i => { if (tex[i.src]) return tex[i.src]; const x = tex[i.src] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, i); [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(a => gl.texParameteri(gl.TEXTURE_2D, ...a)); return x; };
    return (img, k, size, spin, ring, tl) => { size = Math.min(1400, Math.ceil(size)); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, load(img)); if (ring) { const x = load(A.ring); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, x); gl.activeTexture(gl.TEXTURE0); }
      gl.viewport(0, 1400 - size, size, size); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform1i(u.m, 0); gl.uniform1i(u.g, 1); gl.uniform1f(u.k, k); gl.uniform1f(u.s, spin); gl.uniform1f(u.px, 2.6 * k / size); gl.uniform1f(u.ring, ring ? 1 : 0); gl.uniform2f(u.tl, ...tl); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return [el, size]; };
  })();
  function globe(c, x, y, r, p) { const img = A[p.id]; if (r < .5 || !ok(img) || x + r * 2.3 < 0 || x - r * 2.3 > st.size()[0]) return; const sat = p.name === 'Saturn', k = sat ? 2.3 : 1.02;
    if (G && (!sat || ok(A.ring))) { const [el, s] = G(img, k, r * 2 * k * Math.min(2, devicePixelRatio || 1), -clock * .012 + .1, sat, sat ? [.36, .12] : [.2, .3]); c.drawImage(el, 0, 0, s, s, x - r * k, y - r * k, r * 2 * k, r * 2 * k); return; }
    c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); c.drawImage(img, x - r, y - r, r * 4, r * 2); c.restore(); }
  const st = stage(cv, (c, w, h, dt) => {
    clock += dt; t = CALM ? 1 : Math.min(1, t + dt / 1.7); const k = t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, rush = Math.sin(Math.PI * t), dir = cur >= prev ? 1 : -1;
    const wide = w > 1000, room = wide ? w - 420 : w, X = room * .5, Y = wide ? h * .5 : h * (w > 700 ? .33 : .32), F = Math.min(h * (wide ? .3 : .17), room * .27);
    for (const [q, v, z] of dust) { const x = ((q * w - clock * 5 * z - dir * k * 900 * z) % w + w) % w; c.fillStyle = `rgba(214,226,255,${.18 + z * .5})`; c.fillRect(x, v * h, 1.4 + rush * 70 * z, 1.4); }
    const draw = (p, off) => {
      if (p === E) return globe(c, X + off, Y, F, p);
      const giant = p.r > E.r * 3; let ex, ey, px = X, s = F / p.r * (p.name === 'Saturn' ? .72 : 1);
      if (!giant) { s = Math.min(F / E.r, (room - 60) / 2.3 / (p.r + E.r)); const a = p.r * s, b = E.r * s, g = wide ? 46 : 20; ex = X - (a * 2 + b * 2 + g) / 2 + b; px = X + (a * 2 + b * 2 + g) / 2 - a; ey = Y; }
      else { const r = p.r * s, e = E.r * s; ex = X - (p.name === 'Saturn' ? r * 1.62 : r) - e - (wide ? 26 : 8); ey = Y + r * (p.name === 'Saturn' ? 1.02 : .72); }
      globe(c, px + off, Y, p.r * s, p); globe(c, ex + off, ey, E.r * s, E);
      c.fillStyle = '#fff'; c.font = '15px Arial,sans-serif'; c.textAlign = 'center'; c.fillText('Earth', ex + off, ey + E.r * s + 21); };
    if (t < 1) draw(PL[prev], -dir * k * w * 1.1); draw(PL[cur], dir * (1 - k) * w * 1.1);
    if (!ok(A.ship)) return;
    const sw = wide ? 150 : 92, sh = sw * A.ship.naturalHeight / A.ship.naturalWidth, sx = room * (wide ? .72 : .78) + dir * rush * 60, sy = (wide ? h * .84 : Y + F * 1.42) + Math.sin(clock * 1.3) * 6, fl = sw * (.2 + rush * .75) + Math.sin(clock * 30) * 4;
    c.save(); c.translate(sx, sy); c.scale(-dir, 1); const g = c.createLinearGradient(sw * .44, 0, sw * .44 + fl, 0); g.addColorStop(0, '#fff2d0'); g.addColorStop(.25, '#ff9a33'); g.addColorStop(1, 'rgba(255,120,30,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(sw * .45, sh * .07); c.lineTo(sw * .45 + fl, sh * .15); c.lineTo(sw * .45, sh * .23); c.fill(); c.drawImage(A.ship, -sw / 2, -sh / 2, sw, sh); c.restore();
  });
  const fly = i => { if (i === cur || i < 0 || i > 7) return; prev = cur; cur = i; t = 0; card(); st.paint(); const b = nav.children[i]; nav.scrollTo({ left: b.offsetLeft - nav.clientWidth / 2 + b.offsetWidth / 2, behavior: CALM ? 'auto' : 'smooth' }); };
  PL.forEach((p, i) => { const b = document.createElement('button'); b.textContent = p.name; b.type = 'button'; b.addEventListener('click', () => { st.wake(); fly(i); }); nav.append(b); });
  card(); addEventListener('load', () => { const b = nav.children[cur]; nav.scrollLeft = b.offsetLeft - nav.clientWidth / 2 + b.offsetWidth / 2; });
}

/* ---------- Potion Grabber: grab, sell, upgrade ---------- */
{
  const cv = $('#potions'), box = $('#tree'), shop = cv.parentElement, say = $('#pg-say'), go = $('#pg-go');
  const A = art('potion', 'potion_common potion_rare potion_legendary potion_unique potion_mythic');
  // The game's 44 upgrades: x, y, parent, icon, effect, rarity it applies to, value, price
  const UP = [[0,0,-1,7,0,0,0.5,50], [1,1,0,8,3,0,3.0,100], [1,-1,0,11,6,0,0.05,150], [-1,-1,0,2,1,3,0.2,200], [-1,1,0,21,9,0,0.1,250], [2,2,1,3,2,0,0.2,250], [2,0,1,8,3,0,3.0,350], [0,2,1,8,3,0,4.0,400], [0,-2,2,11,6,0,0.1,300], [2,-2,2,10,5,0,0.15,500], [-2,0,3,2,1,3,0.3,400], [-2,-2,3,3,2,0,0.3,800], [-2,2,4,21,9,0,0.15,1200], [3,3,5,18,18,4,0.0,700], [3,1,5,3,2,0,0.3,3000], [1,3,7,8,3,0,5.0,2500], [-1,-3,8,11,6,0,0.15,2500], [1,-3,9,10,5,0,0.25,3500], [3,-3,9,9,4,0,3.0,700], [-3,1,10,22,1,4,0.5,3000], [-3,-3,11,3,2,0,0.6,4000], [-3,3,12,22,10,0,0.05,800], [4,2,13,18,19,6,0.0,5000], [4,4,13,20,15,0,0.005,3500], [4,-4,18,9,4,0,5.0,2500], [-4,2,19,23,1,6,0.5,7000], [-2,4,21,13,13,0,0.0,4000], [-4,4,21,22,10,0,0.07,6000], [5,1,22,18,20,7,0.0,18000], [5,5,23,20,15,0,0.01,7000], [3,-5,24,9,4,0,7.0,7000], [5,-5,24,17,7,0,0.1,4000], [-5,3,25,14,1,7,0.5,12000], [-1,5,26,23,11,0,0.02,5000], [-3,5,27,14,12,0,0.01,18000], [4,6,29,20,15,0,0.03,20000], [6,6,29,19,16,0,3.0,12000], [4,-6,31,16,8,0,0.2,2000], [6,-6,31,17,7,0,0.2,5000], [0,6,33,23,11,0,0.02,9000], [7,7,36,15,17,0,0.1,25000], [3,-7,37,16,8,0,0.2,8000], [-1,7,39,12,14,0,0.0,15000], [-2,8,42,14,12,0,0.01,25000]];
  const TIER = [{ id: 'potion_common', v: 10, r: 1 }, { id: 'potion_rare', v: 50, r: 2 }, { id: 'potion_legendary', v: 200, r: 4 }, { id: 'potion_unique', v: 1000, r: 6 }, { id: 'potion_mythic', v: 4500, r: 7 }];
  const pc = v => +(v * 100).toFixed(1) + '%', WHO = { 3: 'common and rare', 4: 'legendary', 6: 'unique', 7: 'mythic' };
  const text = ([, , , , k, r, v]) => [`All potions sell for ${pc(v)} more`, `${WHO[r]} potions sell for ${pc(v)} more`, `Potions sell for ${pc(v)} more if the bag is full`, `The bag holds ${v} more potions`, `Rounds last ${v} seconds longer`, `Potions appear ${pc(v)} more often`, `Potions fall ${pc(v)} slower`, `Broken common and rare potions cost ${pc(v)} less time`, `Broken legendary or better potions cost ${pc(v)} less time`, `Rare potions appear ${pc(v)} more`, `Legendary potions appear ${pc(v)} more`, `Unique potions appear ${pc(v)} more`, `Mythic potions appear ${pc(v)} more`, 'Unlocks unique potions', 'Unlocks mythic potions', `${pc(v)} more chance of a shiny potion`, `Shiny potions sell for ${v} times their price`, `${pc(v)} chance of doubling a shiny potion`, 'Legendary potions take no room in the bag', 'Unique potions take no room in the bag', 'Mythic potions take no room in the bag'][k].replace(/^./, s => s.toUpperCase());
  const own = UP.map(() => false), fmt = n => n < 1e4 ? Math.round(n).toLocaleString('en-US') : (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  let S, coins = 0, live = false, left = 0, bag = [], pots = [], bits = [], spawn = 0, played = false;
  function stats() { // the same starting numbers as the game: 10 second rounds, room for 5, one potion a second
    S = { all: 1, rar: { 3: 1, 4: 1, 6: 1, 7: 1 }, full: 1, cap: 5, time: 10, rate: 1, slow: 0, pen: [0, 0], odds: [.65, .3, .05, 0, 0], shiny: .01, mult: 2, dup: 0, free: {} };
    const more = (i, v) => { v = Math.min(v, S.odds[0]); S.odds[i] += v; S.odds[0] -= v; };
    UP.forEach(([, , , , k, r, v], i) => { if (!own[i]) return; [() => { S.all += v; }, () => { S.rar[r] += v; }, () => { S.full += v; }, () => { S.cap += v; }, () => { S.time += v; }, () => { S.rate += v; }, () => { S.slow += v; }, () => { S.pen[0] += v; }, () => { S.pen[1] += v; }, () => more(1, v), () => more(2, v), () => more(3, v), () => more(4, v), () => more(3, .01), () => more(4, .001), () => { S.shiny += v; }, () => { S.mult = v; }, () => { S.dup += v; }, () => { S.free[2] = 1; }, () => { S.free[3] = 1; }, () => { S.free[4] = 1; }][k](); }); }
  const used = () => bag.filter(p => !S.free[p.k]).length;
  const hud = () => { $('#pg-bag').textContent = `${used()}/${S.cap}`; $('#pg-coins').textContent = fmt(coins); };
  const Y = h => h * .765; // the table top in the workshop art
  function start() { played = live = true; left = S.time; bag = []; pots = []; bits = []; spawn = .15; shop.classList.add('live'); hud(); st.wake(); }
  function end() { live = false; bits = []; const full = used() >= S.cap, sum = bag.reduce((n, p) => n + Math.max(1, Math.round(TIER[p.k].v * S.all * S.rar[p.k < 2 ? 3 : TIER[p.k].r] * (full ? S.full : 1) * (p.shiny ? S.mult : 1))), 0); coins += sum;
    $('#pg-sold').textContent = sum ? `${bag.length} potion${bag.length > 1 ? 's' : ''} sold for ${fmt(sum)}` : 'Nothing in the bag this time'; go.textContent = 'Next round'; shop.classList.remove('live'); $('#pg-time').style.width = '0%'; hud(); show();
    const can = UP.some((u, i) => ready(i) && coins >= u[7]); say.textContent = can ? 'You can afford an upgrade. The ones that glow are ready to buy.' : 'Not enough for an upgrade yet. Play another round.'; }
  go.addEventListener('click', start);
  const st = stage(cv, (c, w, h, dt) => {
    const pw = clamp(w * .15, 50, 62);
    if (dt) {
      if ((spawn -= dt) < 0) { spawn = Math.max(.25, 1 / (S.rate)) / (live ? 1 : .6); let q = Math.random(), k = 0; while (k < 4 && (q -= S.odds[k]) > 0) k++; pots.push({ k, x: pw + Math.random() * (w - pw * 2), y: -pw, a: Math.random() * 6, v: (Math.random() < .5 ? -1 : 1) * (.35 + Math.random()), shiny: Math.random() < S.shiny }); }
      pots.forEach(p => { p.y += h * .36 * (1 - S.slow) * dt; p.a += p.v * dt; if (p.y > Y(h)) { p.gone = true; bits.push({ x: p.x, y: Y(h), t: 0, txt: live ? '-' + (S.time * .1 * (1 - S.pen[p.k > 1 ? 1 : 0])).toFixed(1) + 's' : '', c: '#ffb3a6' }); if (live) left -= S.time * .1 * Math.max(0, 1 - S.pen[p.k > 1 ? 1 : 0]); } });
      pots = pots.filter(p => !p.gone); bits.forEach(b => { b.t += dt; }); bits = bits.filter(b => b.t < .7);
      if (live) { left -= dt; $('#pg-time').style.width = clamp(left / S.time, 0, 1) * 100 + '%'; if (left <= 0) end(); }
    }
    pots.forEach(p => { if (p.shiny) { const g = c.createRadialGradient(p.x, p.y, 4, p.x, p.y, pw); g.addColorStop(0, 'rgba(255,240,150,.9)'); g.addColorStop(1, 'rgba(255,240,150,0)'); c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, pw, 0, TAU); c.fill(); } put(c, A[TIER[p.k].id], p.x, p.y, pw * (p.k > 3 ? 1.15 : 1), p.a); });
    c.font = '25px Bree,serif'; c.textAlign = 'center'; bits.forEach(b => { c.globalAlpha = 1 - b.t / .7; c.lineWidth = 5; c.strokeStyle = '#3a1c14'; c.strokeText(b.txt, b.x, b.y - 14 - b.t * 50); c.fillStyle = b.c; c.fillText(b.txt, b.x, b.y - 14 - b.t * 50); }); c.globalAlpha = 1;
  });
  cv.addEventListener('pointerdown', e => { if (!live) return; const [x, y] = at(cv, e); let b = null, d = 58; pots.forEach(p => { const q = Math.hypot(p.x - x, p.y - y); if (q < d) { d = q; b = p; } }); if (!b) return;
    if (!S.free[b.k] && used() >= S.cap) { if (!bits.some(q => q.txt === 'Bag full')) bits.push({ x: b.x, y: b.y, t: 0, txt: 'Bag full', c: '#ffd76a' }); return; }
    b.gone = true; pots = pots.filter(p => !p.gone); bag.push(b); if (b.shiny && Math.random() < S.dup) bag.push(b); bits.push({ x: b.x, y: b.y, t: 0, txt: b.shiny ? 'Shiny!' : '+1', c: '#ffe9a8' }); hud(); });

  /* the tree */
  const G = 82, X0 = -6.6, Y0 = -8.3, px = ([x, y]) => [(x - X0) * G, (y - Y0) * G], inner = document.createElement('div'); inner.style.cssText = `width:${15 * G}px;height:${18.2 * G}px`; box.append(inner);
  inner.innerHTML = `<svg width="${15 * G}" height="${18.2 * G}" aria-hidden="true">${UP.map((u, i) => { if (u[2] < 0) return ''; const a = px(UP[u[2]]), b = px(u); return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#a8aba0" stroke-width="19"/>`; }).join('')}</svg>`;
  const ready = i => !own[i] && (UP[i][2] < 0 || own[UP[i][2]]);
  const nodes = UP.map((u, i) => { const b = document.createElement('button'), p = px(u); b.type = 'button'; b.className = 'node'; b.style.left = p[0] + 'px'; b.style.top = p[1] + 'px'; b.innerHTML = `<i class="ic" style="--k:${u[3]}"></i>`;
    const info = () => { say.textContent = `${text(u)}. ` + (own[i] ? 'Yours.' : ready(i) ? `Costs ${fmt(u[7])}.` : 'Buy the upgrade before it first.'); };
    b.addEventListener('pointerenter', info); b.addEventListener('focus', info);
    b.addEventListener('click', () => { if (moved) return; info(); if (!ready(i)) return; if (coins < u[7]) { say.textContent = `${text(u)}. Costs ${fmt(u[7])}, and you have ${fmt(coins)}.`; return; } coins -= u[7]; own[i] = true; stats(); hud(); show(); say.textContent = own.every(Boolean) ? 'That is the whole tree. Well played.' : `Bought. ${text(u)}.`; });
    inner.append(b); return b; });
  function show() { nodes.forEach((b, i) => { const r = ready(i); b.className = 'node' + (own[i] ? ' own' : r ? ' open' : '') + (r && coins >= UP[i][7] ? ' can' : ''); b.tabIndex = r ? 0 : -1; b.setAttribute('aria-label', `${text(UP[i])}, ${own[i] ? 'owned' : r ? 'costs ' + UP[i][7] : 'locked'}`); }); }
  let pan = null, moved = false; const centre = () => { const p = px([0, 0]); box.scrollLeft = p[0] - box.clientWidth / 2; box.scrollTop = p[1] - box.clientHeight / 2 + 26; };
  box.addEventListener('pointerdown', e => { moved = false; if (e.pointerType === 'mouse') pan = [e.clientX, e.clientY, box.scrollLeft, box.scrollTop]; });
  addEventListener('pointermove', e => { if (!pan) return; const x = e.clientX - pan[0], y = e.clientY - pan[1]; if (Math.hypot(x, y) > 6) { moved = true; box.classList.add('drag'); } if (moved) { box.scrollLeft = pan[2] - x; box.scrollTop = pan[3] - y; } });
  addEventListener('pointerup', () => { pan = null; box.classList.remove('drag'); });
  let bw = 0; new ResizeObserver(() => { if (box.clientWidth !== bw) { bw = box.clientWidth; centre(); } }).observe(box);
  stats(); hud(); show();
}

/* ---------- Bugzonia: claim tiles, most ground wins ---------- */
{
  const svg = $('#hex'), W = 7, H = 5, S = 50, SQ = .66, NS = 'http://www.w3.org/2000/svg', rw = Math.sqrt(3) * S, TURNS = 15;
  // cut from the game: picture, its size, and where the middle of the base is
  const LOOK = { 1: [['ant-1', 328, 305, 168, 207, 318], ['ant-2', 233, 246, 113, 190, 226]], 2: [['termite-1', 342, 251, 144, 178, 288], ['termite-2', 282, 322, 139, 243, 278]] };
  let own, bugs, left, over, busy = false, focus = false;
  svg.setAttribute('viewBox', `0 -34 ${rw * (W + .5)} ${(1.5 * S * (H - 1) + 2 * S) * SQ + 50}`);
  const mid = i => { const x = i % W, y = Math.floor(i / W); return [rw * (x + .5 + (y % 2) / 2), (S + 1.5 * S * y) * SQ]; };
  const near = i => { const x = i % W, y = Math.floor(i / W), o = y % 2; return [[x - 1, y], [x + 1, y], [x - 1 + o, y - 1], [x + o, y - 1], [x - 1 + o, y + 1], [x + o, y + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < W && b < H).map(([a, b]) => b * W + a); };
  const pts = k => [...Array(6)].map((_, i) => [Math.cos((i + .5) * TAU / 6) * (S - 2), Math.sin((i + .5) * TAU / 6) * (S - 2) * SQ + k].map(n => n.toFixed(1))).join(' ');
  const free = i => !bugs.some(b => b.at === i), count = k => own.filter(o => o === k).length, TILE = ['ground', 'ant', 'termite'];
  const el = (h) => { const t = document.createElementNS(NS, 'g'); t.innerHTML = h; return t.firstChild; };
  svg.innerHTML = '<g id="bz-t"></g><g id="bz-b"></g>'; const [gt, gb] = svg.children;
  const cells = Array.from({ length: W * H }, (_, i) => { const [x, y] = mid(i), g = el(`<g data-i="${i}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><polygon points="${pts(11)}" fill="#3a2811"/><g transform="scale(1 ${SQ}) rotate(${(i * 37 % 6) * 60})"><image x="${-rw / 2 + 2}" y="${-S + 2}" width="${rw - 4}" height="${2 * S - 4}" preserveAspectRatio="none"/></g><polygon points="${pts(0)}" fill="transparent"/></g>`); gt.append(g); return g; });
  function draw(lock) {
    const legal = new Set(over || lock ? [] : bugs.filter(b => b.k === 1).flatMap(b => near(b.at).filter(free)));
    cells.forEach((g, i) => { const src = `assets/bugzonia/${TILE[own[i]]}.webp`, im = g.querySelector('image'), go = legal.has(i); if (im.getAttribute('href') !== src) im.setAttribute('href', src); g.lastChild.setAttribute('class', go ? 'lit' : ''); g.setAttribute('class', go ? 'go' : '');
      if (go) { g.setAttribute('role', 'button'); g.tabIndex = 0; g.setAttribute('aria-label', `Move to column ${i % W + 1}, row ${Math.floor(i / W) + 1}, ${['neutral', 'yours', 'theirs'][own[i]]}`); } else { g.removeAttribute('role'); g.removeAttribute('tabindex'); g.removeAttribute('aria-label'); } });
    bugs.forEach(b => { const [x, y] = mid(b.at); b.el.style.transform = `translate(${x}px,${y}px)`; b.el.querySelector('.ring')?.setAttribute('opacity', over || lock ? 0 : 1); });
    bugs.slice().sort((a, b) => a.at - b.at).forEach((b, i) => { if (gb.children[i] !== b.el) gb.insertBefore(b.el, gb.children[i]); });
    $('#bz-you').textContent = count(1); $('#bz-ai').textContent = count(2); $('#bz-turn').textContent = left; $('#bz-ball').classList.toggle('green', !!lock);
  }
  function step(b, to) { b.at = to; own[to] = b.k; }
  function reply() { let best = null, top = -1e9;
    bugs.filter(b => b.k === 2).forEach(b => near(b.at).filter(free).forEach(i => { const v = [2, 3, 0][own[i]] + near(i).filter(j => own[j] !== 2).length * .22 + Math.random() * .6; if (v > top) { top = v; best = [b, i]; } })); if (best) step(...best); }
  function go(i) { if (over || busy || !free(i)) return; const b = bugs.filter(b => b.k === 1 && near(b.at).includes(i)).sort((p, q) => q.last - p.last)[0]; if (!b) return; busy = true; step(b, i); b.last = left; draw(true);
    setTimeout(() => { reply(); left--; const a = count(1), z = count(2); if (!left) { over = true; $('#bz-say').textContent = a > z ? `The ants win, ${a} tiles to ${z}.` : a < z ? `The termites win, ${z} tiles to ${a}.` : `A draw, ${a} tiles each.`; } busy = false; draw(); if (focus) { svg.querySelector('.go')?.focus(); focus = false; } }, CALM ? 0 : 620); }
  function reset() { own = Array(W * H).fill(0); gb.innerHTML = ''; busy = false;
    bugs = [[2, 7, 0], [2, 21, 1], [1, 13, 0], [1, 27, 1]].map(([k, at, n]) => { const [f, w, h, cx, cy, d] = LOOK[k][n], z = 70 / d; return { k, at, last: 0, el: el(`<g class="bug">${k === 1 ? `<g class="ring" transform="scale(1 ${SQ})"><image href="assets/bugzonia/select.webp" x="-45" y="-45" width="90" height="90"/></g>` : ''}<image href="assets/bugzonia/${f}.webp" x="${-cx * z}" y="${-cy * z - 3}" width="${w * z}" height="${h * z}"/></g>`) }; });
    bugs.forEach(b => { own[b.at] = b.k; gb.append(b.el); }); left = TURNS; over = false; draw(); }
  svg.addEventListener('click', e => { const g = e.target.closest('.go'); if (g) go(+g.dataset.i); });
  svg.addEventListener('keydown', e => { const g = e.target.closest('.go'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); focus = true; go(+g.dataset.i); } });
  $('#bz-new').addEventListener('click', () => { reset(); $('#bz-say').textContent = 'You play the ants. Pick one of the lit tiles to move there and claim it.'; });
  reset();
}
