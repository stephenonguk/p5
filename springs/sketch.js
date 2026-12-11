// Springy Grid: a mesh of dots on springs. Each dot is sprung to its home and
// to its four neighbours, so a shove ripples outward through the grid. A Ramp
// logo chases the cursor on its own loose spring and ploughs through the dots;
// a click sends a shockwave out from the logo.

const INK = '#000';
const YELLOW = '#E4F222';
const BG = '#F2F5F9';
const GAP = 44;
const R = 11;

// Dots
const HOME = 38;        // pull back to home
const COUPLE = 210;     // pull towards neighbours' displacement: carries ripples
const DAMP = 2.6;       // low, so they overshoot and wobble
const PUSH_R = 190;     // logo's reach, px
const PUSH = 5200;      // logo's push
const WAKE = 7;         // extra push from the logo's speed

// Logo
const LOGO_SIZE = 120;  // px across
const LOGO_K = 95;      // spring towards the cursor
const LOGO_DAMP = 0.42; // damping ratio: a little overshoot when you stop
const EX = { x: -0.87, y: 0.49 }; // extrusion direction, as in Bills
const LOGO_DEPTH = 14;

// Ramp symbol (01_RAMP_Essentials/01_Logos/Symbol/IconRamp.svg), 19 x 19 units.
const RAMP_PATH = 'M18.5447 17.2183V17.2887L8.44458 17.2923V17.2183C9.90099 16.3839 10.9063 15.534 11.8109 14.6459H15.9582L18.5447 17.2183ZM16.0422 3.87542L13.4821 1.32812H13.4077C13.4077 1.32812 13.4509 6.07536 9.15239 10.3929C4.9463 14.6185 0 14.628 0 14.628V14.702L2.60811 17.2935C2.60811 17.2935 7.48243 17.3424 11.7881 13.0583C16.0782 8.78857 16.0422 3.87542 16.0422 3.87542Z';
let logoPath;

let dots = [];
let cols = 0;
let rows = 0;
let waves = [];
const logo = { x: 0, y: 0, vx: 0, vy: 0, rot: 0, squash: 1 };

function setup() {
  createCanvas(windowWidth, windowHeight);
  logoPath = new Path2D(RAMP_PATH);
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
  // Leans into the turn and stretches with speed.
  const sp = Math.hypot(logo.vx, logo.vy);
  logo.rot += (constrain(logo.vx / 2200, -0.5, 0.5) - logo.rot) * Math.min(1, dt * 10);
  logo.squash += (1 + Math.min(sp / 3000, 0.3) - logo.squash) * Math.min(1, dt * 12);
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
          const k = band * 9000 * Math.max(0, 1 - w.r / 1100);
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

  // Dots: flat extruded, black body down-left, yellow face; they stretch along
  // their motion and flash white when moving fast.
  noStroke();
  fill(INK);
  for (const d of dots) {
    circle(d.x - 4, d.y + 2.5, R * 2 + 6);
  }
  for (const d of dots) {
    const sp = Math.hypot(d.vx, d.vy);
    const s = 1 + Math.min(sp / 700, 0.8);
    push();
    translate(d.x, d.y);
    rotate(Math.atan2(d.vy, d.vx));
    stroke(INK);
    strokeWeight(3);
    fill(sp > 320 ? '#fff' : YELLOW);
    ellipse(0, 0, R * 2 * s, (R * 2) / s);
    pop();
  }

  drawLogo();
}

function drawLogo() {
  const ctx = drawingContext;
  const k = LOGO_SIZE / 19;
  const place = (ox, oy) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(pixelDensity(), pixelDensity());
    ctx.translate(logo.x + ox, logo.y + oy);
    ctx.rotate(logo.rot);
    ctx.scale(logo.squash, 1 / logo.squash);
    ctx.scale(k, k);
    ctx.translate(-9.5, -9.5);
  };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 6 / k;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  // Extrusion: the outlined silhouette stacked down-left.
  for (let d = LOGO_DEPTH; d > 0; d -= 1) {
    place(EX.x * d, EX.y * d);
    ctx.stroke(logoPath);
    ctx.fill(logoPath);
  }
  // Face: outline, then a white face with the yellow laid over it nudged away
  // from the light (up-left, as in Bills), leaving a flat highlight on the lit edges.
  place(0, 0);
  ctx.stroke(logoPath);
  ctx.fillStyle = '#fff';
  ctx.fill(logoPath);
  ctx.save();
  place(0, 0);
  ctx.clip(logoPath);
  place(2.2, 2.9);
  ctx.fillStyle = YELLOW;
  ctx.fill(logoPath);
  ctx.restore();
  ctx.restore();
}

function mousePressed() {
  waves.push({ x: logo.x, y: logo.y, r: 0 });
  logo.squash = 1.35;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  build();
}
