// Springy Grid: a mesh of dots on springs. Each dot is sprung to its home and
// to its four neighbours, so a shove ripples outward through the grid. A Ramp
// logo (flat black) chases the cursor on its own loose spring and ploughs
// through the dots; a click sends a shockwave out from the logo. Dots never
// stretch and are drawn one at a time, body then face, so the 3D holds up
// even when they crowd. The logo is solid: dots collide with its actual
// shape (a distance map built at load) and never sit on top of it.

const INK = '#000';
const YELLOW = '#E4F222';
const BG = '#F2F5F9';
const GAP = 44;
const R = 11;

// Dots
const HOME = 48;        // pull back to home
const COUPLE = 190;     // pull towards neighbours' displacement: carries ripples
const DAMP = 4.2;       // still a little overshoot, but it settles
const PUSH_R = 170;     // logo's reach, px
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

// Distance map of the logo, in logo units (19 x 19 box), for collisions.
// Positive outside the shape, negative inside.
const FIELD_PAD = 4.5;   // units of margin round the 19 x 19 box
const FIELD_N = 110;     // samples per side
let field = null;
// A dot's footprint: face plus its body offset down-left, as one circle.
const DOT_OFF = { x: -2, y: 1.25 };
const DOT_CLEAR = R + 1.5 + 2.4 + 2; // px: face, stroke, half the body offset, a hair of air

let dots = [];
let cols = 0;
let rows = 0;
let waves = [];
const logo = { x: 0, y: 0, vx: 0, vy: 0, rot: 0 };

function setup() {
  createCanvas(windowWidth, windowHeight);
  logoPath = new Path2D(RAMP_PATH);
  field = buildField();
  logo.x = width / 2;
  logo.y = height / 2;
  build();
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
      dots.push({ hx, hy, x: hx, y: hy, vx: 0, vy: 0 });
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

// Rasterise the logo and measure, for every sample, the distance to the edge.
function buildField() {
  const N = FIELD_N;
  const span = 19 + 2 * FIELD_PAD;
  const cell = span / N;
  const cv = document.createElement('canvas');
  cv.width = N;
  cv.height = N;
  const g = cv.getContext('2d');
  g.scale(1 / cell, 1 / cell);
  g.translate(FIELD_PAD, FIELD_PAD);
  g.fill(logoPath);
  const px = g.getImageData(0, 0, N, N).data;
  const inside = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    inside[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  }
  // Edge samples: inside ones touching outside.
  const edge = [];
  for (let y = 1; y < N - 1; y++) {
    for (let x = 1; x < N - 1; x++) {
      const i = y * N + x;
      if (inside[i] && (!inside[i - 1] || !inside[i + 1] || !inside[i - N] || !inside[i + N])) {
        edge.push(x, y);
      }
    }
  }
  const dist = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let best = Infinity;
      for (let e = 0; e < edge.length; e += 2) {
        const dx = edge[e] - x;
        const dy = edge[e + 1] - y;
        const d = dx * dx + dy * dy;
        if (d < best) {
          best = d;
        }
      }
      const d = Math.sqrt(best) * cell;
      dist[y * N + x] = inside[y * N + x] ? -d : d + cell * 0.5;
    }
  }
  return { dist, N, cell };
}

// Distance (logo units) from logo-local point (u, v) to the logo, bilinear.
function fieldAt(u, v) {
  const { dist, N, cell } = field;
  const fx = (u + FIELD_PAD) / cell - 0.5;
  const fy = (v + FIELD_PAD) / cell - 0.5;
  if (fx < 0 || fy < 0 || fx >= N - 1 || fy >= N - 1) {
    return Infinity;
  }
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const i = y0 * N + x0;
  const a = dist[i] + (dist[i + 1] - dist[i]) * tx;
  const b = dist[i + N] + (dist[i + N + 1] - dist[i + N]) * tx;
  return a + (b - a) * ty;
}

// Push a dot out of the logo if its footprint would touch it. Returns true if it did.
function collideLogo(d) {
  const k = LOGO_SIZE / 19;
  const cx = d.x + DOT_OFF.x - logo.x;
  const cy = d.y + DOT_OFF.y - logo.y;
  if (cx * cx + cy * cy > Math.pow(LOGO_SIZE * 0.75 + DOT_CLEAR, 2)) {
    return false;
  }
  // World to logo units: undo the logo's rotation and scale; its origin is the box centre.
  const c = Math.cos(-logo.rot);
  const s = Math.sin(-logo.rot);
  const u = (cx * c - cy * s) / k + 9.5;
  const v = (cx * s + cy * c) / k + 9.5;
  const clear = DOT_CLEAR / k;
  const D = fieldAt(u, v);
  if (D >= clear) {
    return false;
  }
  // Out along the distance map's slope.
  const e = 0.25;
  let gx = fieldAt(u + e, v) - fieldAt(u - e, v);
  let gy = fieldAt(u, v + e) - fieldAt(u, v - e);
  let gl = Math.hypot(gx, gy);
  if (!isFinite(gl) || gl < 1e-6) {
    gx = u - 9.5;
    gy = v - 9.5;
    gl = Math.hypot(gx, gy) || 1;
  }
  gx /= gl;
  gy /= gl;
  // Back to world.
  const nx = gx * Math.cos(logo.rot) - gy * Math.sin(logo.rot);
  const ny = gx * Math.sin(logo.rot) + gy * Math.cos(logo.rot);
  const push = (clear - D) * k;
  d.x += nx * push;
  d.y += ny * push;
  // Moving into the logo (relative to it)? Take on its speed along the normal.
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
    // Last word: the logo is solid. A few passes, since one push out of the
    // notch between the logo's two strokes can land against the other one.
    for (let n = 0; n < 8 && collideLogo(d); n++) {}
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

  // Dots: flat extruded, black body down-left, yellow face. Each dot is drawn
  // whole (body, then face) top row first, so a dot that crowds its neighbour
  // sits in front of it like a real stack instead of losing its edge.
  stroke(INK);
  strokeWeight(3);
  for (const d of dots) {
    fill(INK);
    circle(d.x - 4, d.y + 2.5, R * 2);
    fill(YELLOW);
    circle(d.x, d.y, R * 2);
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
