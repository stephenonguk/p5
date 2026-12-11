// Springy Grid: a mesh of spinning coins on springs. Each coin is sprung to its
// home and to its four neighbours, so a shove ripples outward through the grid.
// A Ramp logo (flat black) chases the cursor on its own loose spring and
// ploughs through them; a click sends a shockwave out from the logo. The logo
// clears a round hole in the field: nothing gets inside a circle that wraps
// the whole logo, so no coin ever touches it.
//
// The coins are the Bills coin (lib/coin.js). Drawing hundreds of them every
// frame would be too slow, so one coin's full spin is rendered once at load
// into a strip of frames, and each coin just shows the frame for its angle.

const INK = '#000';
const BG = '#F2F5F9';
const GAP = 54;
const R = 17;            // coin radius, px

// Coins
const COIN_TILT = 0.4;   // flip axis tipped towards you, so the edge reads mid-turn
const SPIN = 1.6;        // radians per second at rest
const SPIN_KICK = 0.012; // extra spin per px/s of the coin's own speed
const SPIN_FRAMES = 48;  // pre-rendered frames for one full turn
let spinFrames = null;   // [{ img, half }] once the coin is rendered

// Dots
const HOME = 48;        // pull back to home
const COUPLE = 190;     // pull towards neighbours' displacement: carries ripples
const DAMP = 4.2;       // still a little overshoot, but it settles
const PUSH_R = 190;     // logo's reach, px (past the clearing, so dots ease aside first)
const PUSH = 2300;      // logo's push
const WAKE = 1.2;       // extra push from the logo's speed
const WAVE = 4200;      // click shockwave strength
const MAX_SHIFT = 0.62; // furthest a dot strays from home, in grid gaps

// Logo
const LOGO_SIZE = 120;  // px across
const LOGO_K = 95;      // spring towards the cursor
const LOGO_DAMP = 0.42; // damping ratio: a little overshoot when you stop

// The Ramp symbol's path comes from lib/ramp.js (RAMP_PATH, 19 x 19 units).
let logoPath;

// The clearing: a circle round the logo, measured from its outline at load.
let logoRadius = LOGO_SIZE * 0.7; // px, replaced by the measured value
// A coin's footprint: radius, the edge's thickness when it's tipped, a hair of air.
const DOT_OFF = { x: 0, y: 0 };
const DOT_CLEAR = R + 4 + 2;

let dots = [];
let cols = 0;
let rows = 0;
let waves = [];
const logo = { x: 0, y: 0, vx: 0, vy: 0, rot: 0 };

function setup() {
  createCanvas(windowWidth, windowHeight);
  logoPath = new Path2D(RAMP_PATH);
  logoRadius = measureLogoRadius();
  logo.x = width / 2;
  logo.y = height / 2;
  build();
  // The $ needs its font before the coin can be rendered.
  document.fonts.load('100px Pirata').then(() => (spinFrames = renderSpin()));
}

// One coin's spin, as SPIN_FRAMES little canvases at screen resolution.
function renderSpin() {
  const pd = Math.max(2, pixelDensity());
  const half = R + 8; // room for the edge when it's side-on
  const frames = [];
  for (let f = 0; f < SPIN_FRAMES; f++) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = Math.ceil(half * 2 * pd);
    const g = cv.getContext('2d');
    g.scale(pd, pd);
    Coin.draw(g, { x: half, y: half, z: 1, a: (f / SPIN_FRAMES) * TWO_PI, tilt: COIN_TILT, roll: 0 },
      R / Coin.R, { line: 2.2, reeds: 28 });
    frames.push(cv);
  }
  return { frames, half };
}

function build() {
  dots = [];
  cols = Math.ceil(width / GAP) + 2;
  rows = Math.ceil(height / GAP) + 2;
  const ox = (width - (cols - 1) * GAP) / 2;
  const oy = (height - (rows - 1) * GAP) / 2;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const hx = ox + i * GAP;
      const hy = oy + j * GAP;
      // Start angles run in a diagonal wave, so the field turns like a ripple.
      dots.push({ hx, hy, x: hx, y: hy, vx: 0, vy: 0, a: (i + j) * 0.45 });
    }
  }
}

function target() {
  const inside = mouseX > 0 && mouseY > 0 && mouseX < width && mouseY < height;
  if (inside && (mouseX !== 0 || mouseY !== 0)) {
    return [mouseX, mouseY];
  }
  // No cursor: the logo idles round a slow loop.
  const t = millis() / 1000;
  return [width / 2 + Math.cos(t * 0.7) * width * 0.25, height / 2 + Math.sin(t * 1.1) * height * 0.2];
}

function stepLogo(dt) {
  const [tx, ty] = target();
  const c = 2 * LOGO_DAMP * Math.sqrt(LOGO_K);
  logo.vx += (LOGO_K * (tx - logo.x) - c * logo.vx) * dt;
  logo.vy += (LOGO_K * (ty - logo.y) - c * logo.vy) * dt;
  logo.x += logo.vx * dt;
  logo.y += logo.vy * dt;
  // Leans a little into the turn.
  logo.rot += (constrain(logo.vx / 3000, -0.35, 0.35) - logo.rot) * Math.min(1, dt * 10);
}

// Furthest point of the logo's ink from its centre, in px at LOGO_SIZE.
function measureLogoRadius() {
  const N = 190; // 10 samples per logo unit
  const cv = document.createElement('canvas');
  cv.width = N;
  cv.height = N;
  const g = cv.getContext('2d');
  g.scale(N / 19, N / 19);
  g.fill(logoPath);
  const px = g.getImageData(0, 0, N, N).data;
  let far = 0;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (px[(y * N + x) * 4 + 3] > 0) {
        far = Math.max(far, Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2));
      }
    }
  }
  return ((far + 1) / N) * LOGO_SIZE;
}

// Keep a dot's footprint outside the clearing: straight out from the logo's
// centre, so the hole stays round whatever the logo's shape or tilt.
function collideLogo(d) {
  const cx = d.x + DOT_OFF.x - logo.x;
  const cy = d.y + DOT_OFF.y - logo.y;
  const min = logoRadius + DOT_CLEAR;
  const dist = Math.hypot(cx, cy);
  if (dist >= min) {
    return false;
  }
  const nx = dist > 1e-6 ? cx / dist : 1;
  const ny = dist > 1e-6 ? cy / dist : 0;
  d.x += nx * (min - dist);
  d.y += ny * (min - dist);
  // Moving inward (relative to the logo)? Take on its speed along the normal.
  const rel = (d.vx - logo.vx) * nx + (d.vy - logo.vy) * ny;
  if (rel < 0) {
    d.vx -= nx * rel;
    d.vy -= ny * rel;
  }
  return true;
}

function stepDots(dt) {
  const sp = Math.hypot(logo.vx, logo.vy);
  waves.forEach((w) => (w.r += 1100 * dt));
  waves = waves.filter((w) => w.r < Math.hypot(width, height));
  const at = (i, j) => dots[j * cols + i];

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const d = at(i, j);
      const ux = d.x - d.hx;
      const uy = d.y - d.hy;
      let fx = -HOME * ux - DAMP * d.vx;
      let fy = -HOME * uy - DAMP * d.vy;
      // Neighbours: pulled towards their average displacement.
      let n = 0;
      let ax = 0;
      let ay = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const e = i + di >= 0 && i + di < cols && j + dj >= 0 && j + dj < rows && at(i + di, j + dj);
        if (e) {
          ax += e.x - e.hx;
          ay += e.y - e.hy;
          n++;
        }
      }
      fx += COUPLE * (ax / n - ux);
      fy += COUPLE * (ay / n - uy);
      // The logo ploughs through: pushed away, harder the faster it moves.
      const dx = d.x - logo.x;
      const dy = d.y - logo.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < PUSH_R) {
        const k = Math.pow(1 - dist / PUSH_R, 2) * (PUSH + sp * WAKE);
        fx += (dx / dist) * k;
        fy += (dy / dist) * k;
      }
      for (const w of waves) {
        const wx = d.hx - w.x;
        const wy = d.hy - w.y;
        const wd = Math.hypot(wx, wy) || 1;
        const band = 1 - Math.abs(wd - w.r) / 70;
        if (band > 0) {
          const k = band * WAVE * Math.max(0, 1 - w.r / 1100);
          fx += (wx / wd) * k;
          fy += (wy / wd) * k;
        }
      }
      d.fx = fx;
      d.fy = fy;
    }
  }
  for (const d of dots) {
    d.vx += d.fx * dt;
    d.vy += d.fy * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    // Soft leash: past MAX_SHIFT the dot is eased back, so the grid never tangles.
    // The logo collision runs after it, so the logo still wins where they touch.
    const ux = d.x - d.hx;
    const uy = d.y - d.hy;
    const u = Math.hypot(ux, uy);
    const lim = GAP * MAX_SHIFT;
    if (u > lim) {
      // Eased back rather than snapped, so dots the logo shoved don't pop.
      const to = lim + (u - lim) * 0.7;
      d.x = d.hx + (ux / u) * to;
      d.y = d.hy + (uy / u) * to;
      const out = (d.vx * ux + d.vy * uy) / u;
      if (out > 0) {
        d.vx -= (ux / u) * out;
        d.vy -= (uy / u) * out;
      }
    }
    // Last word: nothing gets inside the clearing.
    collideLogo(d);
  }
}

function draw() {
  const dt = Math.min(deltaTime / 1000, 1 / 30);
  // Substeps keep the stiff mesh stable.
  for (let s = 0; s < 3; s++) {
    stepLogo(dt / 3);
    stepDots(dt / 3);
  }
  background(BG);

  // Coins: each turns steadily, faster while it's being shoved, and shows the
  // pre-rendered frame for its angle. Top row first, so crowded coins stack.
  for (const d of dots) {
    d.a += (SPIN + Math.hypot(d.vx, d.vy) * SPIN_KICK) * dt;
  }
  if (spinFrames) {
    const ctx = drawingContext;
    const { frames, half } = spinFrames;
    const n = frames.length;
    for (const d of dots) {
      const f = ((Math.round((d.a / TWO_PI) * n) % n) + n) % n;
      ctx.drawImage(frames[f], d.x - half, d.y - half, half * 2, half * 2);
    }
  }

  drawLogo();
}

function drawLogo() {
  // Flat, solid black.
  const ctx = drawingContext;
  const k = LOGO_SIZE / 19;
  ctx.save();
  ctx.translate(logo.x, logo.y);
  ctx.rotate(logo.rot);
  ctx.scale(k, k);
  ctx.translate(-9.5, -9.5);
  ctx.fillStyle = INK;
  ctx.fill(logoPath);
  ctx.restore();
}

function mousePressed() {
  waves.push({ x: logo.x, y: logo.y, r: 0 });
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  build();
}
