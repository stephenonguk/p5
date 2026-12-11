// Coin Cannon: receipts drift around the page. Click one and it bursts into
// the Bills coins; a fresh receipt pops in somewhere else. Bigger totals pay
// out more coins. A click on empty space just flicks out a couple of coins.

const INK = '#000';
const BG = '#FFFFFF';
const YELLOW = '#E4F222';
const EX = { x: -0.87, y: 0.49 }; // extrusion direction, as in Bills
const GRAVITY = 1700;
const COIN_SCALE = 0.42;     // px per coin unit
const MAX_COINS = 60;        // the coin is heavy to draw; oldest go first past this

// Receipts
const RECEIPT_W = 150;
const RECEIPT_H = 214;
const RECEIPT_DEPTH = 10;
const TEETH = 9;             // zigzag teeth along the torn bottom
const DRIFT = [35, 70];      // px per second
const RESPAWN_DELAY = 0.45;  // seconds after a burst before the next one pops in
const POP_IN = 0.55;         // seconds to pop in
const COINS_PER_DOLLAR = 1 / 4;

let coins = [];
let receipts = [];
let rings = [];
let pending = [];            // respawns waiting: { at, awayFrom }
let clock = 0;

function setup() {
  createCanvas(windowWidth, windowHeight);
  document.fonts.load('100px Pirata');
  document.fonts.load('800 20px InterV');
  const n = receiptCount();
  for (let i = 0; i < n; i++) {
    pending.push({ at: 0.15 + i * 0.18, awayFrom: null });
  }
}

function receiptCount() {
  return width * height > 900000 ? 4 : width * height > 400000 ? 3 : 2;
}

// ---------- receipts ----------

function makeReceipt(awayFrom) {
  const s = random(0.85, 1.12) * Math.min(1, Math.max(0.7, width / 1100));
  const w = RECEIPT_W * s;
  const h = RECEIPT_H * s;
  const m = Math.hypot(w, h) / 2 + 10;
  // Somewhere clear of the burst and the other receipts.
  let best = null;
  let bestScore = -1;
  for (let t = 0; t < 30; t++) {
    const x = random(m, width - m);
    const y = random(m, height - m);
    let score = Infinity;
    for (const r of receipts) {
      score = Math.min(score, Math.hypot(r.x - x, r.y - y));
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
  const sp = random(DRIFT[0], DRIFT[1]);
  const items = Array.from({ length: Math.floor(random(3, 6)) }, () => random(0.3, 0.62));
  const total = random([12.5, 18, 24.99, 36.4, 48, 64.2, 84.2, 99.95, 120]);
  return {
    x: best.x, y: best.y, w, h,
    vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
    rot0: random(-0.25, 0.25),
    phase: random(TWO_PI),
    born: clock,
    hover: 0,
    items,
    total,
    header: random(0.45, 0.7),
  };
}

function receiptAngle(r) {
  return r.rot0 + Math.sin(clock * 0.9 + r.phase) * 0.07;
}

function receiptScale(r) {
  // Pop in with an overshoot (ease out back), then grow a touch on hover.
  const u = constrain((clock - r.born) / POP_IN, 0, 1);
  const c1 = 2.2;
  const pop = 1 + (c1 + 1) * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
  return pop * (1 + 0.07 * r.hover);
}

function stepReceipts(dt) {
  for (const r of receipts) {
    r.x += r.vx * dt;
    r.y += r.vy * dt + Math.sin(clock * 1.3 + r.phase) * 6 * dt;
    const m = Math.hypot(r.w, r.h) / 2 - 20;
    if (r.x < m && r.vx < 0 || r.x > width - m && r.vx > 0) {
      r.vx *= -1;
    }
    if (r.y < m && r.vy < 0 || r.y > height - m && r.vy > 0) {
      r.vy *= -1;
    }
    const target = r === hitReceipt(mouseX, mouseY) ? 1 : 0;
    r.hover += (target - r.hover) * Math.min(1, dt * 14);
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
  const { w, h } = r;
  const k = w / RECEIPT_W; // detail scale
  const lw = 4;
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(receiptAngle(r));
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Extrusion, then face.
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  const depth = RECEIPT_DEPTH * (1 + 0.6 * r.hover);
  for (let d = depth; d > 0; d -= 1) {
    ctx.save();
    // The extrusion stays screen-aligned: undo the receipt's rotation.
    const a = -receiptAngle(r);
    ctx.translate((EX.x * Math.cos(a) - EX.y * Math.sin(a)) * d / s, (EX.x * Math.sin(a) + EX.y * Math.cos(a)) * d / s);
    receiptPath(ctx, w, h);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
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
    y += 13 * k;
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
    const a = -receiptAngle(r);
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
  const n = constrain(Math.round(r.total * COINS_PER_DOLLAR) + 6, 9, 26);
  fireCoins(r.x, r.y, n, 1, Math.PI, true);
  rings.push({ x: r.x, y: r.y, born: clock, size: Math.max(r.w, r.h) });
  pending.push({ at: clock + RESPAWN_DELAY, awayFrom: { x: r.x, y: r.y } });
}

// ---------- coins ----------

// Shots out of (x, y). spread: half-angle around straight up. radial: a burst
// in every direction with an upward kick, rather than a fan.
function fireCoins(x, y, n, power, spread, radial) {
  for (let i = 0; i < n; i++) {
    const a = radial ? random(TWO_PI) : -HALF_PI + random(-spread, spread);
    const v = (radial ? random(300, 950) : random(700, 1200)) * power;
    coins.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - (radial ? random(450, 850) : 0),
      z: random(0.55, 1.0),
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
  coins = coins.filter((c) => c.y < height + 200);
}

// ---------- loop ----------

function mousePressed() {
  const r = hitReceipt(mouseX, mouseY);
  if (r) {
    cashIn(r);
  } else {
    fireCoins(mouseX, mouseY, 2, 0.8, 0.5, false);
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
  stepReceipts(dt);
  stepCoins(dt);
  document.body.style.cursor = hitReceipt(mouseX, mouseY) ? 'pointer' : 'default';

  background(BG);
  const ctx = drawingContext;
  receipts.forEach((r) => drawReceipt(ctx, r));

  // Burst ring: a black outline that flies out and thins away.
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
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
