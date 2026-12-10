// Placeholder animation: replace setup() and draw() with your own.
// Draw in W x H coordinates; the canvas scales to fit any window.
const W = 1080;
const H = 1920;
const LOOP_SECONDS = 4;

function setup() {
  createCanvas(W, H);
  fitCanvas();
}

function draw() {
  const t = (millis() / 1000 / LOOP_SECONDS) % 1; // 0..1, loops

  background(255);
  noStroke();
  fill(0);
  translate(W / 2, H / 2);
  rotate(t * TWO_PI);
  rectMode(CENTER);
  rect(0, 0, 300, 300);
}

function fitCanvas() {
  const s = min(windowWidth / W, windowHeight / H);
  const canvas = document.querySelector('canvas');
  canvas.style.width = `${W * s}px`;
  canvas.style.height = `${H * s}px`;
}

function windowResized() {
  fitCanvas();
}
