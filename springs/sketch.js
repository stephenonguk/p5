// Springy Grid (stand-in demo): a field of dots on springs. The cursor pushes
// them away; a click sends a shove ring out from where you clicked.

const INK = '#000';
const YELLOW = '#E4F222';
const BG = '#F2F5F9';
const GAP = 46;
const R = 12;
const STIFF = 90;
const DAMP = 0.55;
const PUSH = 140;   // cursor reach, px
let dots = [];
let waves = [];

function setup() {
  createCanvas(windowWidth, windowHeight);
  build();
}

function build() {
  dots = [];
  const cols = Math.ceil(width / GAP) + 1;
  const rows = Math.ceil(height / GAP) + 1;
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

function draw() {
  const dt = Math.min(deltaTime / 1000, 1 / 30);
  background(BG);
  const c = 2 * DAMP * Math.sqrt(STIFF);
  const has = mouseX > 0 && mouseY > 0 && mouseX < width && mouseY < height;
  waves.forEach((w) => (w.r += 900 * dt));
  waves = waves.filter((w) => w.r < Math.hypot(width, height));

  for (const d of dots) {
    let fx = STIFF * (d.hx - d.x) - c * d.vx;
    let fy = STIFF * (d.hy - d.y) - c * d.vy;
    if (has) {
      const dx = d.hx - mouseX;
      const dy = d.hy - mouseY;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < PUSH) {
        const k = Math.pow(1 - dist / PUSH, 2) * 60;
        fx += (dx / dist) * k * STIFF * 0.5;
        fy += (dy / dist) * k * STIFF * 0.5;
      }
    }
    for (const w of waves) {
      const dx = d.hx - w.x;
      const dy = d.hy - w.y;
      const dist = Math.hypot(dx, dy) || 1;
      const band = 1 - Math.abs(dist - w.r) / 60;
      if (band > 0) {
        const k = band * 2600 * Math.max(0, 1 - w.r / 900);
        fx += (dx / dist) * k;
        fy += (dy / dist) * k;
      }
    }
    d.vx += fx * dt;
    d.vy += fy * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
  }

  // Flat extruded dots: black body offset down-left, yellow face on top.
  // Dots stretch along their motion.
  noStroke();
  fill(INK);
  for (const d of dots) {
    circle(d.x - 4, d.y + 2.5, R * 2 + 6);
  }
  for (const d of dots) {
    const sp = Math.hypot(d.vx, d.vy);
    const s = 1 + Math.min(sp / 900, 0.6);
    push();
    translate(d.x, d.y);
    rotate(Math.atan2(d.vy, d.vx));
    stroke(INK);
    strokeWeight(3);
    fill(sp > 260 ? '#fff' : YELLOW);
    ellipse(0, 0, R * 2 * s, (R * 2) / s);
    pop();
  }
}

function mousePressed() {
  waves.push({ x: mouseX, y: mouseY, r: 0 });
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  build();
}
