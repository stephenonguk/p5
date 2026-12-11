// Receipt Blaster: the cursor is the Ramp logo, and it blasts receipts.
// Receipts float around the page as rigid bodies, knocking into
// each other and the walls. A receipt's total sets how long it is (1 to 10
// lines) and how many coins it pays out. Click one and it bursts into Bills coins,
// shoving its neighbours away; a fresh receipt pops in somewhere else.
// A click on empty space just flicks out a couple of coins.

const INK = '#000';
const BG = '#FFFFFF';
const YELLOW = '#E4F222';
const GRAVITY = 1700;
const COIN_SCALE = 0.42;     // px per coin unit
const MAX_COINS = 60;        // the coin is heavy to draw; oldest go first past this

// Receipts
const RECEIPT_W = 150;
const LINE_H = 13;           // one item line, at full size
const TOTAL_RANGE = [4, 150];
const LINES = [1, 10];
const COIN_Z = 0.75;         // every coin the same size
const TEETH = 9;             // zigzag teeth along the torn bottom
const CRUISE = [45, 85];     // px per second each receipt settles back to
const BOUNCE = 0.85;         // restitution, receipts and walls
const SPIN_DAMP = 0.35;      // angular damping per second
const UPRIGHT = 3.2;         // pull back towards its resting tilt after a knock
const RESPAWN_DELAY = 0.45;  // seconds after a burst before the next one pops in
const POP_IN = 0.55;         // seconds to pop in
const SHOVE_R = 480;         // a burst shoves receipts within this far
const SHOVE = 520;

let coins = [];
let receipts = [];
let rings = [];
let pending = [];            // respawns waiting: { at, awayFrom }
let clock = 0;

// The Ramp logo cursor.
const AIM_SIZE = 64;         // px across
let aimPath;
const aim = { shown: false, kick: 0, kv: 0, lean: 0 };
let blasts = [];             // blast lines: { x, y, born }

function setup() {
  createCanvas(windowWidth, windowHeight);
  document.fonts.load('100px Pirata');
  document.fonts.load('800 20px InterV');
  aimPath = new Path2D(RAMP_PATH);
  document.addEventListener('mousemove', () => (aim.shown = true));
  document.addEventListener('mouseleave', () => (aim.shown = false));
  window.addEventListener('blur', () => (aim.shown = false));
  const n = receiptCount();
  for (let i = 0; i < n; i++) {
    pending.push({ at: 0.15 + i * 0.18, awayFrom: null });
  }
}

function receiptCount() {
  return width * height > 900000 ? 4 : width * height > 400000 ? 3 : 2;
}

// 0 for the smallest total, 1 for the biggest.
function totalT(total) {
  return constrain((total - TOTAL_RANGE[0]) / (TOTAL_RANGE[1] - TOTAL_RANGE[0]), 0, 1);
}

// ---------- receipts ----------

function makeReceipt(awayFrom) {
  const total = Math.round(random(TOTAL_RANGE[0], TOTAL_RANGE[1]) * 20) / 20; // to 5 cents
  const lines = Math.round(lerp(LINES[0], LINES[1], totalT(total)));
  const k = Math.min(1, Math.max(0.7, width / 1100));
  const w = RECEIPT_W * k;
  // Header, date, rule, items, rule, total chip, torn foot.
  const h = (126 + LINE_H * lines) * k;
  const m = Math.hypot(w, h) / 2 + 10;
  // Somewhere clear of the burst and the other receipts.
  let best = null;
  let bestScore = -1;
  for (let t = 0; t < 40; t++) {
    const x = random(Math.min(m, width / 2), Math.max(width - m, width / 2));
    const y = random(Math.min(m, height / 2), Math.max(height - m, height / 2));
    let score = Infinity;
    for (const r of receipts) {
      score = Math.min(score, Math.hypot(r.x - x, r.y - y) - Math.hypot(r.w, r.h) / 2);
    }
    if (awayFrom) {
      score = Math.min(score, Math.hypot(awayFrom.x - x, awayFrom.y - y));
    }
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  const a = random(TWO_PI);
  const cruise = random(CRUISE[0], CRUISE[1]);
  const mass = (w * h) / 1000;
  return {
    x: best.x, y: best.y, w, h, k,
    vx: Math.cos(a) * cruise, vy: Math.sin(a) * cruise,
    ang: random(-0.3, 0.3), av: random(-0.3, 0.3),
    rest: random(-0.22, 0.22), // the tilt it settles back to
    cruise,
    mass,
    inertia: (mass * (w * w + h * h)) / 12,
    born: clock,
    hover: 0,
    items: Array.from({ length: lines }, () => random(0.3, 0.62)),
    total,
    header: random(0.45, 0.7),
  };
}

function receiptScale(r) {
  // Pop in with an overshoot (ease out back), then grow a touch on hover.
  const u = constrain((clock - r.born) / POP_IN, 0, 1);
  const c1 = 2.2;
  const pop = 1 + (c1 + 1) * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
  return pop * (1 + 0.07 * r.hover);
}

// The receipt's four corners in world space (the torn foot counts as square).
function corners(r, pad) {
  const c = Math.cos(r.ang);
  const s = Math.sin(r.ang);
  const hw = r.w / 2 + pad;
  const hh = r.h / 2 + pad;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([lx, ly]) =>
    [r.x + lx * c - ly * s, r.y + lx * s + ly * c]);
}

// Deepest corner of A inside box B: { px, py, nx, ny, depth }, normal pointing
// out of B towards A's corner. null if none.
function cornerInBox(A, B) {
  const c = Math.cos(-B.ang);
  const s = Math.sin(-B.ang);
  let best = null;
  for (const [px, py] of corners(A, 0)) {
    const dx = px - B.x;
    const dy = py - B.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const ox = B.w / 2 - Math.abs(lx);
    const oy = B.h / 2 - Math.abs(ly);
    if (ox <= 0 || oy <= 0) {
      continue;
    }
    // Out through the nearest face.
    const depth = Math.min(ox, oy);
    let nlx = 0;
    let nly = 0;
    if (ox < oy) {
      nlx = Math.sign(lx) || 1;
    } else {
      nly = Math.sign(ly) || 1;
    }
    // Back to world.
    const nx = nlx * Math.cos(B.ang) - nly * Math.sin(B.ang);
    const ny = nlx * Math.sin(B.ang) + nly * Math.cos(B.ang);
    if (!best || depth > best.depth) {
      best = { px, py, nx, ny, depth };
    }
  }
  return best;
}

// Impulse between A and B (or a wall when B is null) at contact point p,
// along normal n pointing from A towards B, overlapping by depth.
function resolve(A, B, px, py, nx, ny, depth) {
  if (B) {
    const tot = A.mass + B.mass;
    A.x -= nx * depth * (B.mass / tot);
    A.y -= ny * depth * (B.mass / tot);
    B.x += nx * depth * (A.mass / tot);
    B.y += ny * depth * (A.mass / tot);
  } else {
    A.x -= nx * depth;
    A.y -= ny * depth;
  }
  const rax = px - A.x;
  const ray = py - A.y;
  let vrx = -(A.vx - A.av * ray);
  let vry = -(A.vy + A.av * rax);
  let rbx = 0;
  let rby = 0;
  if (B) {
    rbx = px - B.x;
    rby = py - B.y;
    vrx += B.vx - B.av * rby;
    vry += B.vy + B.av * rbx;
  }
  const vn = vrx * nx + vry * ny;
  if (vn >= 0) {
    return; // already separating
  }
  const raXn = rax * ny - ray * nx;
  const rbXn = rbx * ny - rby * nx;
  let denom = 1 / A.mass + (raXn * raXn) / A.inertia;
  if (B) {
    denom += 1 / B.mass + (rbXn * rbXn) / B.inertia;
  }
  const j = (-(1 + BOUNCE) * vn) / denom;
  A.vx -= (j * nx) / A.mass;
  A.vy -= (j * ny) / A.mass;
  A.av -= (j * raXn) / A.inertia;
  if (B) {
    B.vx += (j * nx) / B.mass;
    B.vy += (j * ny) / B.mass;
    B.av += (j * rbXn) / B.inertia;
  }
}

function stepReceipts(dt) {
  for (const r of receipts) {
    r.x += r.vx * dt;
    r.y += r.vy * dt;
    r.ang += r.av * dt;
    // Spin freely when knocked, then come back upright so the total reads.
    let off = (r.ang - r.rest) % TWO_PI;
    if (off > PI) {
      off -= TWO_PI;
    } else if (off < -PI) {
      off += TWO_PI;
    }
    r.av -= off * UPRIGHT * dt;
    r.av *= Math.pow(SPIN_DAMP, dt);
    // Ease back to cruising speed after a knock, so they never stall or race.
    const sp = Math.hypot(r.vx, r.vy) || 1;
    const f = 1 + ((r.cruise - sp) / sp) * Math.min(1, dt * 0.9);
    r.vx *= f;
    r.vy *= f;
  }

  // Receipt against receipt. Ones still popping in sit out.
  const live = receipts.filter((r) => clock - r.born > POP_IN * 0.5);
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const A = live[i];
      const B = live[j];
      if (Math.hypot(A.x - B.x, A.y - B.y) > (Math.hypot(A.w, A.h) + Math.hypot(B.w, B.h)) / 2) {
        continue;
      }
      // A corner of one inside the other: push them apart through that face.
      const ab = cornerInBox(A, B); // A's corner inside B
      const ba = cornerInBox(B, A);
      if (ab && (!ba || ab.depth >= ba.depth)) {
        resolve(B, A, ab.px, ab.py, ab.nx, ab.ny, ab.depth);
      } else if (ba) {
        resolve(A, B, ba.px, ba.py, ba.nx, ba.ny, ba.depth);
      }
    }
  }

  // Walls: every corner stays inside.
  const pad = 4;
  for (const r of receipts) {
    for (const [px, py] of corners(r, 0)) {
      const walls = [
        [pad - px, -1, 0],
        [px - (width - pad), 1, 0],
        [pad - py, 0, -1],
        [py - (height - pad), 0, 1],
      ];
      for (const [depth, nx, ny] of walls) {
        if (depth > 0) {
          resolve(r, null, px, py, nx, ny, depth);
        }
      }
    }
  }

  const over = hitReceipt(mouseX, mouseY);
  for (const r of receipts) {
    r.hover += ((r === over ? 1 : 0) - r.hover) * Math.min(1, dt * 14);
  }
}

function receiptPath(ctx, w, h) {
  const z = (w / TEETH) * 0.5; // tooth depth
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2);
  ctx.lineTo(w / 2, -h / 2);
  ctx.lineTo(w / 2, h / 2 - z);
  for (let i = 0; i < TEETH; i++) {
    const x0 = w / 2 - (i / TEETH) * w;
    const step = w / TEETH;
    ctx.lineTo(x0 - step / 2, h / 2);
    ctx.lineTo(x0 - step, h / 2 - z);
  }
  ctx.closePath();
}

function drawReceipt(ctx, r) {
  const s = receiptScale(r);
  if (s <= 0.01) {
    return;
  }
  const { w, h, k } = r;
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(r.ang);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Flat: white paper, black outline.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  receiptPath(ctx, w, h);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.stroke();

  // Print: merchant, date, dashed rule, items, rule, total on a yellow chip.
  const left = -w / 2 + 16 * k;
  const right = w / 2 - 16 * k;
  const inner = right - left;
  let y = -h / 2 + 22 * k;
  const bar = (x, yy, bw, bh) => {
    ctx.beginPath();
    ctx.roundRect(x, yy - bh / 2, bw, bh, bh / 2);
    ctx.fill();
  };
  ctx.fillStyle = INK;
  bar(-inner * r.header / 2, y, inner * r.header, 10 * k);
  y += 15 * k;
  bar(-inner * 0.2, y, inner * 0.4, 4 * k);
  y += 14 * k;
  const rule = (yy) => {
    ctx.save();
    ctx.setLineDash([5 * k, 5 * k]);
    ctx.lineWidth = 2 * k;
    ctx.beginPath();
    ctx.moveTo(left, yy);
    ctx.lineTo(right, yy);
    ctx.stroke();
    ctx.restore();
  };
  rule(y);
  y += 14 * k;
  for (const f of r.items) {
    bar(left, y, inner * f, 5 * k);
    bar(right - inner * 0.18, y, inner * 0.18, 5 * k);
    y += LINE_H * k;
  }
  rule(y);
  y += 22 * k;

  ctx.fillStyle = YELLOW;
  ctx.lineWidth = 3 * k;
  ctx.beginPath();
  ctx.roundRect(left - 5 * k, y - 15 * k, inner + 10 * k, 30 * k, 8 * k);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${11 * k}px InterV, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL', left + 2 * k, y + 1 * k);
  ctx.font = `850 ${16 * k}px InterV, sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(`$${r.total.toFixed(2)}`, right - 2 * k, y + 1 * k);
  ctx.restore();
}

// Topmost receipt under (mx, my), or null.
function hitReceipt(mx, my) {
  for (let i = receipts.length - 1; i >= 0; i--) {
    const r = receipts[i];
    const a = -r.ang;
    const s = receiptScale(r);
    const dx = mx - r.x;
    const dy = my - r.y;
    const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / s;
    const ly = (dx * Math.sin(a) + dy * Math.cos(a)) / s;
    if (Math.abs(lx) < r.w / 2 + 6 && Math.abs(ly) < r.h / 2 + 6) {
      return r;
    }
  }
  return null;
}

function cashIn(r) {
  receipts = receipts.filter((q) => q !== r);
  const t = totalT(r.total);
  // Bigger totals pay out more coins.
  const n = Math.round(lerp(8, 18, t));
  fireCoins(r.x, r.y, n, lerp(0.85, 1.1, t));
  rings.push({ x: r.x, y: r.y, born: clock, size: Math.max(r.w, r.h) });
  pending.push({ at: clock + RESPAWN_DELAY, awayFrom: { x: r.x, y: r.y } });
  // The blast shoves the neighbours.
  for (const q of receipts) {
    const dx = q.x - r.x;
    const dy = q.y - r.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < SHOVE_R) {
      const f = SHOVE * (1 - d / SHOVE_R);
      q.vx += (dx / d) * f;
      q.vy += (dy / d) * f;
      q.av += random(-2.5, 2.5) * (1 - d / SHOVE_R);
    }
  }
}

// ---------- coins ----------

// A burst out of (x, y) in every direction with an upward kick.
function fireCoins(x, y, n, power) {
  for (let i = 0; i < n; i++) {
    const a = random(TWO_PI);
    const v = random(300, 950) * power;
    coins.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - random(450, 850) * power,
      z: COIN_Z,
      a: random(TWO_PI),
      spin: random([-1, 1]) * random(7, 15),
      tilt: random([-1, 1]) * random(0.35, 0.95),
      roll: random(-0.5, 0.5),
      rollSpeed: random([-1, 1]) * random(0.6, 2),
    });
  }
  if (coins.length > MAX_COINS) {
    coins.splice(0, coins.length - MAX_COINS);
  }
}

function stepCoins(dt) {
  for (const c of coins) {
    c.vy += GRAVITY * dt;
    c.vx *= Math.pow(0.6, dt);
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.a += c.spin * dt;
    c.roll += c.rollSpeed * dt;
  }
  coins = coins.filter((c) => c.y < height + 260);
}

// ---------- loop ----------

function mousePressed() {
  // Recoil, and blast lines out of the logo.
  aim.kv += 26;
  blasts.push({ x: mouseX, y: mouseY, born: clock });
  const r = hitReceipt(mouseX, mouseY);
  if (r) {
    cashIn(r);
  } else {
    fireCoins(mouseX, mouseY, 2, 0.7);
  }
}

function draw() {
  const dt = Math.min(deltaTime / 1000, 1 / 30);
  clock += dt;
  pending = pending.filter((p) => {
    if (clock >= p.at && receipts.length < receiptCount()) {
      receipts.push(makeReceipt(p.awayFrom));
      return false;
    }
    return true;
  });
  // Substeps keep fast knocks from tunnelling.
  for (let i = 0; i < 3; i++) {
    stepReceipts(dt / 3);
  }
  stepCoins(dt);
  stepAim(dt);

  background(BG);
  const ctx = drawingContext;
  receipts.forEach((r) => drawReceipt(ctx, r));

  // Burst ring: a thick black outline that snaps out and thins away.
  const RING = 0.28;
  rings = rings.filter((g) => clock - g.born < RING);
  for (const g of rings) {
    const u = (clock - g.born) / RING;
    const e = 1 - Math.pow(1 - u, 3);
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 24 * Math.pow(1 - u, 1.5);
    ctx.beginPath();
    ctx.arc(g.x, g.y, g.size * (0.2 + 0.45 * e), 0, TWO_PI);
    ctx.stroke();
    ctx.restore();
  }

  coins.forEach((c) => Coin.draw(ctx, c, COIN_SCALE));
  drawBlasts(ctx);
  drawAim(ctx);
}

// ---------- the Ramp cursor ----------

function stepAim(dt) {
  // Recoil on a stiff spring; leans in when it's over a receipt.
  const K = 420;
  const C = 2 * 0.45 * Math.sqrt(K);
  aim.kv += (-K * aim.kick - C * aim.kv) * dt;
  aim.kick += aim.kv * dt;
  const over = hitReceipt(mouseX, mouseY) ? 1 : 0;
  aim.lean += (over - aim.lean) * Math.min(1, dt * 14);
}

function drawAim(ctx) {
  if (!aim.shown) {
    return;
  }
  const k = (AIM_SIZE / 19) * (1 + 0.18 * aim.lean - 0.25 * aim.kick);
  ctx.save();
  ctx.translate(mouseX, mouseY);
  ctx.rotate(-0.12 - 0.25 * aim.lean + 0.45 * aim.kick);
  ctx.scale(k, k);
  ctx.translate(-9.5, -9.5);
  // A thin white keyline so it reads over black outlines and coins.
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3 / k;
  ctx.strokeStyle = '#fff';
  ctx.stroke(aimPath);
  ctx.fillStyle = INK;
  ctx.fill(aimPath);
  ctx.restore();
}

// Short black dashes that shoot out from the shot and vanish.
function drawBlasts(ctx) {
  const LIFE = 0.2;
  blasts = blasts.filter((b) => clock - b.born < LIFE);
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  for (const b of blasts) {
    const u = (clock - b.born) / LIFE;
    const e = 1 - Math.pow(1 - u, 3);
    ctx.lineWidth = 7 * (1 - u);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TWO_PI + 0.2;
      const r0 = 26 + 40 * e;
      const r1 = r0 + 22 * (1 - u);
      ctx.beginPath();
      ctx.moveTo(b.x + Math.cos(a) * r0, b.y + Math.sin(a) * r0);
      ctx.lineTo(b.x + Math.cos(a) * r1, b.y + Math.sin(a) * r1);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
