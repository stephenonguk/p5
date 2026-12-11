// Confetti Cannon (stand-in demo): click and hold to fire flat, outlined
// confetti from the cursor. Left alone, it fires the odd burst by itself.

const INK = '#000';
const BG = '#B196F8';
const COLOURS = ['#E4F222', '#FFFFFF', '#E4F222', '#693BE0', '#FF8FCF'];
const GRAVITY = 1400;
let bits = [];
let idle = 0;

function setup() {
  createCanvas(windowWidth, windowHeight);
}

function fire(x, y, n, power) {
  for (let i = 0; i < n; i++) {
    const a = -HALF_PI + random(-0.75, 0.75);
    const v = random(500, 1300) * power;
    bits.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      a: random(TWO_PI),
      va: random(-12, 12),
      flip: random(TWO_PI),
      vf: random(4, 14),
      s: random(14, 30),
      kind: random(['rect', 'circle', 'tri', 'squiggle']),
      col: random(COLOURS),
    });
  }
}

function draw() {
  const dt = Math.min(deltaTime / 1000, 1 / 30);
  background(BG);

  if (mouseIsPressed) {
    fire(mouseX, mouseY, 3, 1);
    idle = 0;
  } else if ((idle += dt) > 1.6) {
    fire(random(width * 0.2, width * 0.8), height + 20, 40, 1.15);
    idle = 0;
  }

  for (const b of bits) {
    b.vy += GRAVITY * dt;
    b.vx *= Math.pow(0.35, dt);
    b.vy *= Math.pow(0.6, dt);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.a += b.va * dt;
    b.flip += b.vf * dt;
  }
  bits = bits.filter((b) => b.y < height + 60);

  strokeJoin(ROUND);
  for (const b of bits) {
    push();
    translate(b.x, b.y);
    rotate(b.a);
    scale(1, Math.cos(b.flip)); // tumbling: squash through the flip
    stroke(INK);
    strokeWeight(3);
    fill(Math.cos(b.flip) > 0 ? b.col : '#000');
    const s = b.s;
    if (b.kind === 'rect') {
      rect(-s / 2, -s / 4, s, s / 2, 2);
    } else if (b.kind === 'circle') {
      circle(0, 0, s * 0.8);
    } else if (b.kind === 'tri') {
      triangle(0, -s / 2, s / 2, s / 2.5, -s / 2, s / 2.5);
    } else {
      noFill();
      strokeWeight(6);
      stroke(INK);
      bezier(-s, 0, -s / 3, -s, s / 3, s, s, 0);
      strokeWeight(3);
      stroke(b.col);
      bezier(-s, 0, -s / 3, -s, s / 3, s, s, 0);
    }
    pop();
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
