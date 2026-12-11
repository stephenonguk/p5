// Coin Grid: a mesh of coins on springs. Each coin is sprung to its
// home and to its four neighbours, so a shove ripples outward through the grid.
// A Ramp logo (flat black) chases the cursor on its own loose spring and
// ploughs through them, spinning them away as it passes; a click sends a
// shockwave out from the logo. The logo
// clears a round hole in the field: nothing gets inside a circle that wraps
// the whole logo, so no coin ever touches it.
//
// The coins are the Bills coin (lib/coin.js). Drawing hundreds of them every
// frame would be too slow, so one coin's full spin is rendered once at load
// into a single sprite sheet, and each coin just copies the frame for its
// angle. One sheet (not a canvas per frame) keeps the GPU from switching
// textures hundreds of times a frame. Each coin's neighbours are worked out
// once, so the physics makes no garbage while it runs.

const INK = '#000';
const BG = '#F2F5F9';
const GAP = 54;
const R = 17;            // coin radius, px

// Coins
const COIN_TILT = 0.4;   // flip axis tipped towards you, so the edge reads mid-turn
// Coins sit still, face-on, until the logo (or a click's shockwave) shoves
// them: then they spin away from it, coins on its left one way and on its
// right the other, and friction brings them back to rest face-on.
const SPIN_GAIN = 0.17;  // spin (rad/s²) per px/s of logo speed, right next to it
const WAVE_SPIN = 1.4;   // shockwave spin (x34 rad/s² at full strength)
const SPIN_FRICTION = 0.18; // share of spin left after a second
const SETTLE = 14;       // pull back to the nearest face-on angle
const SPIN_FRAMES = 48;  // pre-rendered frames for one full turn
let spinFrames = null;   // { sheet, cell, cols, half, pd } once the coin is rendered

// Dots
const HOME = 48;        // pull back to home
const COUPLE = 190;     // pull towards neighbours' displacement: carries ripples
const DAMP = 4.2;       // still a little overshoot, but it settles
const PUSH_R = 190;     // logo's reach, px (past the clearing, so dots ease aside first)
const PUSH = 2300;      // logo's push
const WAKE = 1.2;       // extra push from the logo's speed
const WAVE = 9000;      // click shockwave strength
const WAVE_REACH = 1800; // px the shockwave travels before it's spent
const WAVE_SLACK = 1.3; // extra leash a shockwave gives, in grid gaps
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

// One coin's spin as a sprite sheet: SPIN_FRAMES cells at screen resolution.
function renderSpin() {
  const pd = pixelDensity();
  const half = R + 8; // room for the edge when it's side-on
  const cell = Math.ceil(half * 2 * pd); // device px per cell
  const cols = 8;
  const sheet = document.createElement('canvas');
  sheet.width = cell * cols;
  sheet.height = cell * Math.ceil(SPIN_FRAMES / cols);
  const g = sheet.getContext('2d');
  for (let f = 0; f < SPIN_FRAMES; f++) {
    g.setTransform(pd, 0, 0, pd, (f % cols) * cell, Math.floor(f / cols) * cell);
    Coin.draw(g, { x: half, y: half, z: 1, a: (f / SPIN_FRAMES) * TWO_PI, tilt: COIN_TILT, roll: 0 },
      R / Coin.R, { line: 2.2, reeds: 28, flat: true });
  }
  return { sheet, cell, cols, half, pd };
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
      dots.push({ hx, hy, x: hx, y: hy, vx: 0, vy: 0, fx: 0, fy: 0, a: 0, w: 0, tw: 0, nb: null });
    }
  }
  // Each coin's up/down/left/right neighbours, worked out once.
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const nb = [];
      if (i + 1 < cols) nb.push(dots[j * cols + i + 1]);
      if (i > 0) nb.push(dots[j * cols + i - 1]);
      if (j + 1 < rows) nb.push(dots[(j + 1) * cols + i]);
      if (j > 0) nb.push(dots[(j - 1) * cols + i]);
      dots[j * cols + i].nb = nb;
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
  for (const w of waves) {
    w.r += 1100 * dt;
  }
  if (waves.length && waves[0].r > Math.hypot(width, height)) {
    waves = waves.filter((w) => w.r < Math.hypot(width, height));
  }

  for (let q = 0; q < dots.length; q++) {
    const d = dots[q];
    const ux = d.x - d.hx;
    const uy = d.y - d.hy;
    let fx = -HOME * ux - DAMP * d.vx;
    let fy = -HOME * uy - DAMP * d.vy;
    // Neighbours: pulled towards their average displacement.
    const nb = d.nb;
    let ax = 0;
    let ay = 0;
    for (let e = 0; e < nb.length; e++) {
      ax += nb[e].x - nb[e].hx;
      ay += nb[e].y - nb[e].hy;
    }
    fx += COUPLE * (ax / nb.length - ux);
    fy += COUPLE * (ay / nb.length - uy);
    // The logo ploughs through: pushed away, harder the faster it moves.
    const dx = d.x - logo.x;
    const dy = d.y - logo.y;
    const dist = Math.hypot(dx, dy) || 1;
    let tw = 0; // spin torque this step
    if (dist < PUSH_R) {
      const k = Math.pow(1 - dist / PUSH_R, 2) * (PUSH + sp * WAKE);
      fx += (dx / dist) * k;
      fy += (dy / dist) * k;
      // Spin away from the logo as it goes past: faster and closer spins
      // harder, a logo sitting still spins nothing. Which side of it the coin
      // is on sets the direction.
      tw += Math.sign(dx || 1) * Math.pow(1 - dist / PUSH_R, 2) * sp * SPIN_GAIN;
    }
    for (const w of waves) {
      const wx = d.hx - w.x;
      const wy = d.hy - w.y;
      const wd = Math.hypot(wx, wy) || 1;
      const band = 1 - Math.abs(wd - w.r) / 90;
      if (band > 0) {
        const fade = Math.max(0, 1 - w.r / WAVE_REACH);
        const k = band * WAVE * fade;
        // The wave loosens the leash as it passes, so coins fly out further.
        d.slack = Math.max(d.slack || 0, band * fade * WAVE_SLACK);
        fx += (wx / wd) * k;
        fy += (wy / wd) * k;
        tw += Math.sign(wx || 1) * (k / PUSH) * 34 * WAVE_SPIN;
      }
    }
    d.fx = fx;
    d.fy = fy;
    d.tw = tw;
  }
  const keep = Math.pow(SPIN_FRICTION, dt);
  for (const d of dots) {
    d.vx += d.fx * dt;
    d.vy += d.fy * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    // Spin: shoves add to it, friction bleeds it off, and once it's slow the
    // coin is drawn back to the nearest face-on angle (front or back).
    const rest = Math.round(d.a / PI) * PI;
    // Near rest, extra damping stops it rocking back and forth (fast spins
    // keep only the light friction, so they still carry).
    const brake = Math.abs(d.w) < 2.5 ? 2 * Math.sqrt(SETTLE) * d.w : 0;
    d.w = (d.w + (d.tw + (rest - d.a) * SETTLE - brake) * dt) * keep;
    d.a += d.w * dt;
    // Soft leash: past MAX_SHIFT the dot is eased back, so the grid never tangles.
    // The logo collision runs after it, so the logo still wins where they touch.
    const ux = d.x - d.hx;
    const uy = d.y - d.hy;
    const u = Math.hypot(ux, uy);
    // The slack a shockwave gave eases off, reeling the coin back in.
    d.slack = (d.slack || 0) * Math.exp(-2.2 * dt);
    const lim = GAP * (MAX_SHIFT + d.slack);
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

  // Coins: each shows the pre-rendered frame for its angle. Top row first,
  // so crowded coins stack.
  if (spinFrames) {
    // Straight copies from the sheet in device pixels, snapped to whole pixels
    // so nothing gets resampled.
    const ctx = drawingContext;
    const { sheet, cell, cols: sc, half, pd } = spinFrames;
    const n = SPIN_FRAMES;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let q = 0; q < dots.length; q++) {
      const d = dots[q];
      const x = Math.round((d.x - half) * pd);
      const y = Math.round((d.y - half) * pd);
      if (x > width * pd || y > height * pd || x < -cell || y < -cell) {
        continue;
      }
      const f = ((Math.round((d.a / TWO_PI) * n) % n) + n) % n;
      ctx.drawImage(sheet, (f % sc) * cell, Math.floor(f / sc) * cell, cell, cell, x, y, cell, cell);
    }
    ctx.restore();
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
