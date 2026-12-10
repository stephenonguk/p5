// Bills Bills Bills -> Paid Paid Paid
// Rest: flat black "Bills". Hover near the copy: it cuts to "Paid" and blows up into
// extruded yellow 3D type, and coins rain down, spinning, for as long as you stay.
// The canvas fills the window. The 1155 x 2052 comp layout is scaled to fit and centred
// inside it, and the coins rain across the whole window so nothing crops at a box edge.
//
// Debug: add ?p=1 to the URL to freeze the type at a given blow-up amount (0..1)
// and ?t=2 to freeze the coin rain at a given number of seconds.

const W = 1155;
const H = 2052;

const YELLOW = '#E4F222';
const INK = '#000';
const FONT = 'InterV';

// One screen direction for every extrusion, so type and coins share a light.
const EX = { x: -0.87, y: 0.49 };
{
  const l = Math.hypot(EX.x, EX.y);
  EX.x /= l;
  EX.y /= l;
}

// Each line has its own spring, so the layers arrive at slightly different times.
// rest = comp 1, blown = comp 2. x, y = centre of the cap height, w = ink width.
const LINES = [
  { rest: { x: 570, y: 589, w: 584, rot: 0 },
    blown: { x: 612, y: 540, w: 770, rot: 0.077, depth: 88 },
    stiffness: 190 },
  { rest: { x: 570, y: 929, w: 584, rot: 0 },
    blown: { x: 636, y: 948, w: 1030, rot: -0.118, depth: 110 },
    stiffness: 260 },
  { rest: { x: 570, y: 1263, w: 584, rot: 0 },
    blown: { x: 612, y: 1372, w: 770, rot: 0.077, depth: 88 },
    stiffness: 170 },
];
const DAMPING_RATIO = 0.55; // a little overshoot on hover
const WORD_REST = 'Bills';
const WORD_BLOWN = 'Paid';
const WEIGHT_REST = 500;
const WEIGHT_BLOWN = 820;
const OUTLINE = 4; // visible black outline on the yellow face

// Hover zone around the resting copy, with hysteresis so it does not flicker.
const ZONE = { x0: 278, x1: 862, y0: 450, y1: 1402 };
const ENTER_PAD = 110;
const EXIT_PAD = 240;

// Coins
const COIN_R = 175;
const COIN_RING = 12;
const COIN_RIM = 0.8;      // inner rim radius, fraction of the face
const COIN_RIM_LINE = 6;
const COIN_THICK = 0.13;  // edge thickness, fraction of radius
const COIN_DEPTH = 40;    // comic extrusion, same direction as the type
// Throw: keyed, not physics. Up with ease out 75, hang, down with ease in 75.
// Times are for a full-screen-height move; shorter throws scale by sqrt(distance),
// like a real throw (higher goes take longer).
const RISE_TIME = 0.8;    // seconds up, for a full-height throw
const FALL_TIME = 1.0;    // seconds down, from the top of the arc to off screen
const EASE_UP = 3;        // ease out 75: 1 - (1 - u)^3
const EASE_DOWN = 3;      // ease in 75: u^3
const BURST = 9;          // coins chucked up the moment you hover
const BURST_SPREAD = 0.22; // seconds the opening burst is spread over
const SPAWN_EVERY = 0.3;  // seconds between throws after the burst
const MAX_COINS = 24;

const params = new URLSearchParams(location.search);
const FREEZE_P = params.has('p') ? parseFloat(params.get('p')) : null;
const FREEZE_T = params.has('t') ? parseFloat(params.get('t')) : null;

let ctx;
let fontReady = false;
let hovered = false;
let touchMode = false;
let coins = [];
let spawnClock = 0;
let wasRaining = false;
// Visible window in comp coordinates (set by fitCanvas).
const VIEW = { s: 1, ox: 0, oy: 0, l: 0, r: W, t: 0, b: H };
const lineState = LINES.map(() => ({ p: 0, v: 0 }));

function setup() {
  const c = createCanvas(windowWidth, windowHeight);
  ctx = drawingContext;
  fitCanvas();

  document.fonts.load(`${WEIGHT_REST} 100px ${FONT}`).then(() => {
    return document.fonts.load(`${WEIGHT_BLOWN} 100px ${FONT}`);
  }).then(() => {
    fontReady = true;
  });

  // Touch: a tap toggles the blow-up. Touch moves are ignored.
  c.elt.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      touchMode = true;
      hovered = !hovered;
    }
  });
  document.addEventListener('mouseleave', () => {
    if (!touchMode) {
      hovered = false;
    }
  });

  if (FREEZE_T !== null) {
    randomSeed(7);
    hovered = true;
    simulateCoins(FREEZE_T);
  }
}

function draw() {
  const dt = Math.min(deltaTime / 1000, 1 / 30);

  if (!touchMode) {
    updateHover();
  }
  if (FREEZE_P !== null) {
    lineState.forEach((s) => {
      s.p = FREEZE_P;
      s.v = 0;
    });
  } else {
    stepSprings(dt);
  }
  if (FREEZE_T === null) {
    stepCoins(dt);
  }

  background(255);
  ctx.save();
  ctx.translate(VIEW.ox, VIEW.oy);
  ctx.scale(VIEW.s, VIEW.s);
  coins.filter((c) => !c.front).forEach(drawCoin);
  if (fontReady) {
    LINES.forEach((L, i) => drawLine(L, lineState[i].p));
  }
  coins.filter((c) => c.front).forEach(drawCoin);
  ctx.restore();
}

// ---------- hover + springs ----------

function updateHover() {
  const pad = hovered ? EXIT_PAD : ENTER_PAD;
  const mx = (mouseX - VIEW.ox) / VIEW.s;
  const my = (mouseY - VIEW.oy) / VIEW.s;
  const inside = mx > ZONE.x0 - pad && mx < ZONE.x1 + pad &&
    my > ZONE.y0 - pad && my < ZONE.y1 + pad;
  hovered = inside;
}

function stepSprings(dt) {
  const target = hovered ? 1 : 0;
  const sub = 4;
  const h = dt / sub;
  LINES.forEach((L, i) => {
    const s = lineState[i];
    const k = L.stiffness;
    const c = 2 * DAMPING_RATIO * Math.sqrt(k);
    for (let n = 0; n < sub; n++) {
      s.v += (k * (target - s.p) - c * s.v) * h;
      s.p += s.v * h;
    }
  });
}

// ---------- type ----------

const measureCache = new Map();
function inkMetrics(weight, word) {
  const key = `${Math.round(weight)} ${word}`;
  if (!measureCache.has(key)) {
    ctx.font = `${Math.round(weight)} 100px ${FONT}`;
    ctx.textAlign = 'left';
    const m = ctx.measureText(word);
    const cap = ctx.measureText('B').actualBoundingBoxAscent;
    measureCache.set(key, {
      left: m.actualBoundingBoxLeft,
      right: m.actualBoundingBoxRight,
      cap,
    });
  }
  return measureCache.get(key);
}

function drawLine(L, pRaw) {
  const p = Math.max(pRaw, 0);
  const a = L.rest;
  const b = L.blown;
  const x = lerp(a.x, b.x, pRaw);
  const y = lerp(a.y, b.y, pRaw);
  const rot = lerp(a.rot, b.rot, pRaw);
  const w = Math.max(lerp(a.w, b.w, pRaw), 50);
  const weight = constrain(lerp(WEIGHT_REST, WEIGHT_BLOWN, pRaw), 300, 900);

  // The word cuts on the same frame as the colour: no in-between.
  const word = p < 0.03 ? WORD_REST : WORD_BLOWN;
  const m = inkMetrics(weight, word);
  const size = (w / (m.left + m.right)) * 100;
  const k = size / 100;
  // Draw so the ink box is centred on (x, y).
  const ox = -((m.right - m.left) / 2) * k;
  const oy = (m.cap / 2) * k;

  ctx.font = `${Math.round(weight)} ${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Hard cut from flat black to the yellow 3D look, no colour fade.
  if (p < 0.03) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = INK;
    ctx.fillText(word, ox, oy);
    ctx.restore();
    return;
  }

  const depth = b.depth * p;
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.lineWidth = OUTLINE * 2;
  const step = 2;
  for (let d = depth; d > 0; d -= step) {
    ctx.save();
    ctx.translate(x + EX.x * d, y + EX.y * d);
    ctx.rotate(rot);
    ctx.fillText(word, ox, oy);
    ctx.strokeText(word, ox, oy);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeText(word, ox, oy);
  ctx.fillStyle = YELLOW;
  ctx.fillText(word, ox, oy);
  ctx.restore();
}

// ---------- coins ----------

function spawnCoin(wait) {
  // Thrown up from below the bottom edge: fast up, eased arc, then falls.
  const z = random(0.62, 1.1);
  const R = COIN_R * z;
  const vh = VIEW.b - VIEW.t;
  const x0 = random(VIEW.l, VIEW.r);
  const y0 = VIEW.b + R + 40;
  const mid = (VIEW.l + VIEW.r) / 2;
  const a0 = random(TWO_PI);
  const apex = VIEW.t + random(0.04, 0.5) * vh;
  const yEnd = VIEW.b + R * 2 + 150; // fully off screen, extrusion included
  const jitter = random(0.92, 1.08);
  return {
    x: x0,
    y: y0,
    x0,
    y0,
    z,
    apex,
    yEnd,
    rise: RISE_TIME * Math.sqrt((y0 - apex) / vh) * jitter,
    fall: FALL_TIME * Math.sqrt((yEnd - apex) / vh) * jitter,
    dx: (mid - x0) * random(0.1, 0.35) + random(-180, 180),
    drift: random(-60, 60),
    age: -(wait || 0),
    a0,
    a: a0,
    spinThrow: random([-1, 1]) * random(4, 9), // radians whipped on during the throw
    spin: random([-1, 1]) * random(2.5, 5),
    roll: random(-0.45, 0.45),
    rollSpeed: random([-1, 1]) * random(0.5, 1.4),
    front: random() < 0.45,
  };
}

function stepCoins(dt) {
  // Coins only exist while hovering. Moving away cuts them, with no fall-out.
  const throwing = hovered;
  if (!throwing) {
    coins = [];
  }
  // Wider windows get more coins, so the density matches the comp.
  const widthRatio = Math.max((VIEW.r - VIEW.l) / W, 1);
  if (throwing && !wasRaining) {
    // Opening burst: a handful chucked up together.
    const n = Math.round(BURST * widthRatio);
    for (let i = 0; i < n; i++) {
      coins.push(spawnCoin(random(0, BURST_SPREAD)));
    }
    spawnClock = 0.5;
  }
  wasRaining = throwing;
  if (throwing) {
    spawnClock -= dt;
    while (spawnClock <= 0 && coins.length < MAX_COINS * widthRatio) {
      coins.push(spawnCoin());
      spawnClock += (SPAWN_EVERY / widthRatio) * random(0.5, 1.5);
    }
  } else {
    spawnClock = 0;
  }
  coins.forEach((c) => {
    c.age += dt;
    if (c.age <= 0) {
      return;
    }
    const u = Math.min(c.age / c.rise, 1);
    const e = 1 - Math.pow(1 - u, EASE_UP);
    const v = constrain((c.age - c.rise) / c.fall, 0, 1);
    c.y = c.age < c.rise ? lerp(c.y0, c.apex, e) : lerp(c.apex, c.yEnd, Math.pow(v, EASE_DOWN));
    c.x = c.x0 + c.dx * e + c.drift * c.age;
    c.a = c.a0 + c.spinThrow * e + c.spin * c.age;
    c.roll += c.rollSpeed * dt;
  });
  coins = coins.filter((c) => c.age < c.rise + c.fall);
}

function simulateCoins(seconds) {
  // Deterministic rain for frame boards.
  const dt = 1 / 24;
  lineState.forEach((s) => {
    s.p = 1;
  });
  for (let t = 0; t < seconds; t += dt) {
    stepCoins(dt);
  }
}

function drawCoin(c) {
  const R = COIN_R * c.z;
  const T = R * COIN_THICK;
  const ca = Math.cos(c.a);
  const sa = Math.sin(c.a);
  const cr = Math.cos(c.roll);
  const sr = Math.sin(c.roll);

  // Face point (fx, fy) on the face at offset s along the axis, spun about the
  // coin's vertical axis, rolled, then projected straight on.
  const P = (fx, fy, s) => {
    const X = fx * ca + s * sa;
    const Y = fy;
    return [c.x + X * cr - Y * sr, c.y + X * sr + Y * cr];
  };

  const SEG = 56;
  const front = [];
  const back = [];
  for (let i = 0; i < SEG; i++) {
    const t = (i / SEG) * TWO_PI;
    const fx = Math.cos(t) * R;
    const fy = Math.sin(t) * R;
    front.push(P(fx, fy, -T / 2));
    back.push(P(fx, fy, T / 2));
  }
  const hull = convexHull(front.concat(back));

  // Comic extrusion: the coin silhouette stacked along the shared direction.
  const depth = COIN_DEPTH * c.z;
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.lineWidth = COIN_RING * c.z * 2;
  for (let d = depth; d >= 0; d -= 3) {
    polyPath(hull, EX.x * d, EX.y * d);
    ctx.fill();
    ctx.stroke();
  }

  // The face turned towards us is yellow with a black ring.
  const showFront = ca >= 0;
  const face = showFront ? front : back;
  const s = showFront ? -T / 2 : T / 2;

  polyPath(face, 0, 0);
  ctx.stroke();
  ctx.fillStyle = YELLOW;
  ctx.fill();

  // Plain coin: just a thin raised rim inside the edge.
  const rim = [];
  for (let i = 0; i < SEG; i++) {
    const t = (i / SEG) * TWO_PI;
    rim.push(P(Math.cos(t) * R * COIN_RIM, Math.sin(t) * R * COIN_RIM, s));
  }
  polyPath(rim, 0, 0);
  ctx.lineWidth = COIN_RIM_LINE * c.z;
  ctx.stroke();
}

function polyPath(pts, dx, dy) {
  ctx.beginPath();
  pts.forEach((pt, i) => {
    if (i === 0) {
      ctx.moveTo(pt[0] + dx, pt[1] + dy);
    } else {
      ctx.lineTo(pt[0] + dx, pt[1] + dy);
    }
  });
  ctx.closePath();
}

function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

// ---------- layout ----------

function fitCanvas() {
  resizeCanvas(windowWidth, windowHeight);
  pixelDensity(Math.min(window.devicePixelRatio || 1, 2));
  ctx = drawingContext;
  const s = Math.min(windowWidth / W, windowHeight / H);
  VIEW.s = s;
  VIEW.ox = (windowWidth - W * s) / 2;
  VIEW.oy = (windowHeight - H * s) / 2;
  VIEW.l = -VIEW.ox / s;
  VIEW.r = W + VIEW.ox / s;
  VIEW.t = -VIEW.oy / s;
  VIEW.b = H + VIEW.oy / s;
}

function windowResized() {
  fitCanvas();
}
