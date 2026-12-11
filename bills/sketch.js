// Bills Bills Bills -> Paid Paid Paid
// Rest: flat black "Bills". Hover near the copy: it cuts to "Paid" and blows up into
// extruded yellow 3D type, and coins are chucked up from the bottom, spinning, for as long as you stay.
// The canvas fills the window. The 1155 x 2052 comp layout is scaled to fit and centred
// inside it, and the coins rain across the whole window so nothing crops at a box edge.
//
// Debug: add ?p=1 to the URL to freeze the type at a given blow-up amount (0..1)
// and ?t=2 to freeze the coin rain at a given number of seconds.

const W = 1155;
const H = 2052;

const YELLOW = '#E4F222';
const INK = '#000';
const SHADE = '#AFBA00';     // flat shadow tone
const HIGHLIGHT = '#FFFFFF'; // flat highlight tone
const BG_REST = '#E4F222';   // solar yellow behind "Bills Bills Bills"
const WALL_ON = false;       // the broken brick wall: off for now, set true to bring it back
const BG_COMIC = WALL_ON ? '#B196F8' : '#F2F5F9'; // wall purple, or light grey without it
const HOLE = '#693BE0';      // the dark beyond the hole

// The broken hole, traced from Stephen's frame (its own px). Mapped into the
// comp around the type, and bursting open with it.
const WALL = {
  centre: [670, 450],   // frame px that lands on...
  at: [600, 960],       // ...this comp point
  scale: 1.95,          // frame px -> comp px (big enough that the type sits inside)
  depth: 85,            // wall thickness, comp px, along the type's extrusion direction
  burstFrom: 0.55,      // hole starts at 55% size the moment the type cuts in
  hole: [[514, 82], [672, 70], [672, 128], [808, 128], [810, 210], [925, 212], [914, 306],
    [1020, 307], [1007, 390], [944, 392], [926, 500], [1005, 500], [979, 585], [822, 586],
    [810, 633], [900, 635], [888, 716], [942, 717], [912, 823], [673, 823], [692, 748],
    [548, 748], [522, 824], [355, 813], [376, 718], [415, 717], [415, 648], [328, 648],
    [318, 563], [474, 562], [465, 484], [354, 484], [331, 378], [438, 377], [428, 285],
    [390, 285], [376, 152], [522, 139]],
  // Mortar lines and cracks running on past the hole.
  cracks: [[[465, 84], [514, 82]], [[675, 30], [672, 70]], [[925, 212], [1017, 211]],
    [[1020, 307], [1030, 283]], [[1007, 392], [1040, 392]], [[1005, 500], [1040, 501]],
    [[900, 635], [945, 635]], [[942, 717], [1010, 717]], [[522, 824], [508, 870]],
    [[301, 648], [328, 648]], [[323, 484], [354, 484]], [[237, 378], [331, 378]],
    [[342, 285], [390, 285]], [[372, 130], [376, 152]]],
};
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
    blown: { x: 612, y: 595, w: 770, rot: -0.077, depth: 88 }, // pulled in from 540
    stiffness: 190 },
  { rest: { x: 570, y: 929, w: 584, rot: 0 },
    blown: { x: 636, y: 948, w: 1030, rot: -0.118, depth: 110 },
    stiffness: 260 },
  { rest: { x: 570, y: 1263, w: 584, rot: 0 },
    blown: { x: 612, y: 1310, w: 770, rot: -0.077, depth: 88 }, // pulled in from 1372
    stiffness: 170 },
];
const DAMPING_RATIO = 0.7; // a little overshoot on hover (~15% with the kick)
const KICK = 1.2;          // hover change kicks the spring so it leaves fast (ease out), not from rest
const WORD_REST = 'Bills';
const WORD_BLOWN = 'Paid';
const WEIGHT_REST = 500;
const WEIGHT_BLOWN = 820;
// The 3D type is built from real glyph outlines (static Inter ExtraBold), so each
// extrusion wall knows which way it faces and can be lit.
const BLOWN_FONT_FILE = '../fonts/Inter-ExtraBold-Paid.ttf'; // just P, a, i, d
const TYPE_HIGHLIGHT = 9;   // width of the flat white highlight on lit edges

// Each letter of "Paid" turns towards the cursor on its own spring, so the
// letters follow slightly out of step.
const TILT_RANGE = 650;     // comp px of cursor offset for a full turn
const TILT_LEAN = 0.12;     // max lean, radians (about the line tilts we have)
const TILT_TURN = 0.6;      // how far the extrusion swings away from the cursor
const TILT_STIFF = 70;      // first letter's spring; later letters are softer
const TILT_STAGGER = 0.2;   // each letter's spring is this much softer than the last
const TILT_DAMPING = 0.75;
// Ambient idle wobble on "Paid": each letter rocks and bobs on its own slow
// sine, out of phase with its neighbours, on top of the cursor tilt.
const WOBBLE_TILT = 0.035;  // radians (about 2 degrees)
const WOBBLE_BOB = 6;       // comp px up and down
const WOBBLE_PERIOD = 2.6;  // seconds per rock
const TRACK_BLOWN = -0.03; // 'Paid' tracking, -3% of the font size

// One stroke for everything: the type outline and both coin rings are this wide.
const STROKE = 12;

// Hover zone around the resting copy, with hysteresis so it does not flicker.
const ZONE = { x0: 278, x1: 862, y0: 450, y1: 1402 };
const ENTER_PAD = 110;
const EXIT_PAD = 240;

// Coins
// Each coin is a real 3D disc: flat artwork (outer ring + inner ring) on the face,
// a solid black edge, tumbling in 3D and seen straight on (orthographic).
const COIN_R = 175;
const COIN_INNER = 0.76;  // inner ring's outer edge, fraction of the radius
const COIN_THICK = 0.24;  // edge thickness, fraction of the radius
const COIN_SINK = 0.09;   // centre field sunk this far below the lip, fraction of R
const COIN_EMBOSS = 0.06;  // the $ stands this far proud of the field
const COIN_REEDS = 84;    // reeding lines around the edge
const DETAIL = 4;         // line weight for secondary detail (reeds, field edge, $)
const DOLLAR_FONT = 'Pirata';

// One light for everything: up-left and in front. Toon lighting, three flat
// tones by how much a surface faces it.
const LIGHT = (() => {
  const v = [-0.5, -0.65, -0.57];
  const l = Math.hypot(v[0], v[1], v[2]);
  return v.map((x) => x / l);
})();
const LIT_HIGHLIGHT = 0.8;
const LIT_SHADE = 0.12;
// Throw: keyed, not physics. Up with ease out 45, hang, down with ease in 45.
// Times are for a full-screen-height move; shorter throws scale by sqrt(distance),
// like a real throw (higher goes take longer).
const RISE_TIME = 0.8;    // seconds up, for a full-height throw
const FALL_TIME = 1.0;    // seconds down, from the top of the arc to off screen
const EASE_UP = 2;        // ease out 45: 1 - (1 - u)^2 (75 was ^3)
const EASE_DOWN = 2;      // ease in 45: u^2
// The 💸 to 🤑 slider sets roughly how many coins are in the air.
const COINS_MIN = 3;     // 💸
const COINS_MAX = 40;     // 🤑
const COIN_LIFE = 1.7;    // average seconds a coin is up, to pace the throws
const BURST_SHARE = 0.5;  // half of them come in the opening burst
const BURST_SPREAD = 0.22; // seconds the opening burst is spread over

const params = new URLSearchParams(location.search);
const FREEZE_P = params.has('p') ? parseFloat(params.get('p')) : null;
const FREEZE_T = params.has('t') ? parseFloat(params.get('t')) : null;
const FREEZE_PEEP = params.has('peep') ? parseFloat(params.get('peep')) : null;

// ---------- render mode ----------
// ?render plays a scripted take (TAKE below) on a fixed clock with seeded
// randomness, one frame per window.renderFrame(n) call, so tools/render.mjs can
// save a clean PNG sequence. Same take, same frames, every time.
// Options: &fps=30 &w=1080 &h=1920 &d=1 (pixel density) &seed=7
const RENDER = params.has('render');
const RENDER_FPS = parseFloat(params.get('fps')) || 30;
const RENDER_W = parseInt(params.get('w'), 10) || 1080;
const RENDER_H = parseInt(params.get('h'), 10) || 1920;
const RENDER_D = parseFloat(params.get('d')) || 1;
const RENDER_SEED = parseInt(params.get('seed'), 10) || 7;

// The take. cursor: [seconds, x, y] in comp px (1155 x 2052). The hover zone
// decides when it cuts to "Paid", just like a real mouse; park the cursor off
// the comp to leave. A repeated position is a hold. Moves are smooth curves
// through the keys. amount: [seconds, 0..1], the 💸 to 🤑 slider, eased.
const TAKE = {
  duration: 8,
  cursor: [
    [0, 1350, 2300], [0.9, 1350, 2300],
    [1.7, 720, 1010],
    [2.6, 940, 660],
    [3.6, 340, 1150],
    [4.6, 830, 1320],
    [5.4, 640, 900],
    [6.3, 1420, 2380], [8, 1420, 2380],
  ],
  amount: [[0, 0.2], [2.9, 0.2], [4.1, 1], [8, 1]],
};
let simTime = 0;        // seconds into the take
let renderAmount = 0;   // slider value during the take
let takeCursor = null;  // comp coords during the take

// ---------- peeping critter ----------
// If nobody activates the copy, a little guy peeps out of a hole on the bottom
// line's baseline. Measured from Stephen's frame, in comp px.
const PEEP_ON = false; // the peeping critter: off for now, set true to bring him back
const F = 1 / 24;
const PEEP = {
  firstWait: 3,     // seconds idle after load before the first peep
  againWait: 10,    // seconds hidden between peeps
  open: 0.25,       // hole opens and he rises (ease out 75)
  overshoot: 0.12,  // he stretches 12% too tall, then settles
  settle: 0.12,
  eyesAt: 0.08,     // eyes pop up inside him, with a tiny bounce
  eyesDur: 0.3,
  rollUp: [0.3, 0.45],   // pupils roll clockwise...
  rollDown: [0.55, 0.72], // ...and back down
  roll: 0.3,        // radians (about 17 degrees) around each eye's centre
  // 0.5 hold after he's out, then two blinks of 4 frames shut, 3 open between.
  blinks: [[0.75, 0.75 + 4 * F], [0.75 + 7 * F, 0.75 + 11 * F]],
  closeAt: 0.75 + 11 * F + 1.0, // 1s hold after the second blink
  close: 0.15,      // ducks back down (ease in 75)
  cx: 757,          // his peak, in comp x
  // Outline from Stephen's frame: [x from the peak, height above the baseline].
  mound: [[-259, 0], [-217, 13], [-167, 30], [-117, 50], [-67, 76], [0, 95],
    [66, 76], [100, 60], [133, 41], [183, 23], [233, 13], [273, 0]],
  bar: 14,          // the hole, seen edge-on
  // Eyes: left/right/bottom/height, pupil radius. The right eye is in front.
  eyes: [{ l: -84, r: 10, b: -3, h: 60, pr: 30 }, { l: 1, r: 100, b: -3, h: 52, pr: 28 }],
  look: [-17, -11], // both pupils sit this far from their eye's centre (up-left)
  nudgeLift: 20,    // type nearest him lifts this much
  nudgeTilt: 0.07,  // and tips away from him (radians)
  nudgeReach: 150,  // how far along the line the nudge spreads
};
let peepT = null;     // seconds into the current peep, or null
let peepIdle = 0;
let peepWait = PEEP.firstWait;

let ctx;
let fontReady = false;
let glyphFont = null; // opentype font, via p5's loadFont
const wordCache = new Map();
let hovered = false;
let touchMode = false;
let coins = [];
let spawnClock = 0;
let wasRaining = false;
let mouseSeen = false;
let cursor = null; // comp coords, or null when there's no mouse
const letterState = LINES.map(() => [0, 1, 2, 3, 4, 5].map(() => ({ tx: 0, ty: 0, vx: 0, vy: 0 })));
// Visible window in comp coordinates (set by fitCanvas).
const VIEW = { s: 1, ox: 0, oy: 0, l: 0, r: W, t: 0, b: H };
const lineState = LINES.map(() => ({ p: 0, v: 0 }));

function setup() {
  const c = createCanvas(windowWidth, windowHeight);
  ctx = drawingContext;
  fitCanvas();

  document.fonts.load(`100px ${DOLLAR_FONT}`);
  const restFont = document.fonts.load(`${WEIGHT_REST} 100px ${FONT}`);
  const outlines = new Promise((resolve) => {
    loadFont(BLOWN_FONT_FILE, (f) => {
      glyphFont = f.font;
      resolve();
    });
  });
  Promise.all([restFont, outlines, document.fonts.load(`100px ${DOLLAR_FONT}`)]).then(() => {
    fontReady = true;
    warmUp();
  });

  // Touch: a tap toggles the blow-up. Touch moves are ignored.
  c.elt.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      touchMode = true;
      hovered = !hovered;
    }
  });
  window.addEventListener('mousemove', () => {
    mouseSeen = true;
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

  if (RENDER) {
    noLoop();
    document.querySelector('.amount').style.display = 'none';
    window.sketchReady = () => fontReady;
    window.renderInfo = {
      fps: RENDER_FPS,
      frames: Math.round(TAKE.duration * RENDER_FPS),
      width: Math.round(RENDER_W * RENDER_D),
      height: Math.round(RENDER_H * RENDER_D),
    };
    // Frames must be asked for in order from 0: springs and coins carry state.
    window.renderFrame = (n) => {
      if (n === 0) {
        randomSeed(RENDER_SEED);
      }
      simTime = n / RENDER_FPS;
      redraw();
      const px = takeCursor && [
        (takeCursor.x * VIEW.s + VIEW.ox) * RENDER_D,
        (takeCursor.y * VIEW.s + VIEW.oy) * RENDER_D,
      ];
      return { frame: n, t: simTime, hovered, amount: renderAmount, cursor: px };
    };
  }
}

// Value of a key list at time t. smooth: curves through the keys (holds stay
// still); otherwise ease in-out between keys.
function keyAt(keys, t, smooth) {
  const last = keys.length - 1;
  if (t <= keys[0][0]) {
    return keys[0].slice(1);
  }
  if (t >= keys[last][0]) {
    return keys[last].slice(1);
  }
  let i = 0;
  while (keys[i + 1][0] < t) {
    i++;
  }
  const a = keys[i];
  const b = keys[i + 1];
  const span = b[0] - a[0];
  const u = (t - a[0]) / span;
  if (!smooth) {
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    return a.slice(1).map((v, k) => lerp(v, b[k + 1], e));
  }
  // Cubic Hermite with Catmull-Rom tangents, zero at holds and the ends.
  const same = (p, q) => p.slice(1).every((v, k) => v === q[k + 1]);
  const tangent = (j) => {
    const p = keys[j];
    if (j === 0 || j === last || same(p, keys[j - 1]) || same(p, keys[j + 1])) {
      return p.slice(1).map(() => 0);
    }
    const dtk = keys[j + 1][0] - keys[j - 1][0];
    return p.slice(1).map((_, k) => (keys[j + 1][k + 1] - keys[j - 1][k + 1]) / dtk);
  };
  const m0 = tangent(i);
  const m1 = tangent(i + 1);
  const u2 = u * u;
  const u3 = u2 * u;
  return a.slice(1).map((v, k) =>
    (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * span * m0[k] +
    (-2 * u3 + 3 * u2) * b[k + 1] + (u3 - u2) * span * m1[k]);
}

function applyTake() {
  const [cx, cy] = keyAt(TAKE.cursor, simTime, true);
  takeCursor = { x: cx, y: cy };
  renderAmount = constrain(keyAt(TAKE.amount, simTime, false)[0], 0, 1);
  hovered = inHoverZone(cx, cy);
}

function draw() {
  // Up to 1/20s per frame stays in real time; only a real stall slows things down.
  // Render mode runs on a fixed clock instead.
  const dt = RENDER ? 1 / RENDER_FPS : Math.min(deltaTime / 1000, 1 / 20);

  if (RENDER) {
    applyTake();
  } else if (!touchMode) {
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
  stepPeep(dt);

  if (RENDER) {
    cursor = takeCursor;
  } else if (params.has('mx')) {
    cursor = { x: parseFloat(params.get('mx')), y: parseFloat(params.get('my')) };
  } else if (mouseSeen && !touchMode) {
    cursor = { x: (mouseX - VIEW.ox) / VIEW.s, y: (mouseY - VIEW.oy) / VIEW.s };
  } else {
    cursor = null;
  }

  // Background cuts with the type: yellow at rest, light grey once it's comic.
  const comic = Math.max(...lineState.map((s) => s.p)) >= 0.03;
  const bg = comic ? BG_COMIC : BG_REST;
  background(bg);
  if (document.body.style.background !== bg) {
    document.body.style.background = bg;
    document.body.style.setProperty('--bg', bg);
  }
  ctx.save();
  ctx.translate(VIEW.ox, VIEW.oy);
  ctx.scale(VIEW.s, VIEW.s);
  if (comic && WALL_ON) {
    drawWall(Math.max(...lineState.map((s) => s.p)));
  }
  coins.filter((c) => !c.front).forEach(drawCoin);
  if (fontReady) {
    LINES.forEach((L, i) => drawLine(L, lineState[i].p, i, dt));
  }
  coins.filter((c) => c.front).forEach(drawCoin);
  if (fontReady) {
    drawCritter();
  }
  ctx.restore();
}

// Draw everything the first hover needs once at load (off the visible frame:
// the next frame paints over it), so the first hover doesn't hitch.
function warmUp() {
  const saved = { hovered, wasRaining, spawnClock, coins };
  coins = [];
  ctx.save();
  ctx.translate(VIEW.ox, VIEW.oy);
  ctx.scale(VIEW.s, VIEW.s);
  LINES.forEach((L, i) => drawLine(L, 1, i, 0));
  LINES.forEach((L, i) => drawLine(L, 0.5, i, 0));
  hovered = true;
  wasRaining = false;
  stepCoins(1 / 60);
  coins.forEach((c) => {
    c.age = Math.max(c.age, 0.3);
    drawCoin(c);
  });
  ctx.restore();
  ({ hovered, wasRaining, spawnClock, coins } = saved);
}

// ---------- wall ----------

// The hole in the wall. Its inner faces show where the back of the hole, pushed
// along the extrusion direction, doesn't cover the front: black, like the type's sides.
function drawWall(p) {
  const sc = WALL.scale * lerp(WALL.burstFrom, 1, Math.min(p, 1.15));
  const path = (pts, dx = 0, dy = 0) => {
    const g = new Path2D();
    pts.forEach(([x, y], n) => (n ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy)));
    g.closePath();
    return g;
  };
  ctx.save();
  ctx.translate(WALL.at[0], WALL.at[1]);
  ctx.scale(sc, sc);
  ctx.translate(-WALL.centre[0], -WALL.centre[1]);
  const front = path(WALL.hole);
  const d = WALL.depth / sc;
  ctx.save();
  ctx.clip(front);
  ctx.fillStyle = INK;
  ctx.fill(front);
  ctx.fillStyle = HOLE;
  ctx.fill(path(WALL.hole, EX.x * d, EX.y * d));
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = STROKE / sc;
  ctx.stroke(front);
  WALL.cracks.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  });
  ctx.restore();
}

// ---------- critter ----------

function stepPeep(dt) {
  if (FREEZE_PEEP !== null) {
    peepT = FREEZE_PEEP;
    return;
  }
  const active = hovered || Math.max(...lineState.map((s) => s.p)) >= 0.03;
  if (active || !PEEP_ON) {
    // Activating cuts him (the whole screen cuts anyway) and restarts the wait.
    peepT = null;
    peepIdle = 0;
    peepWait = PEEP.firstWait;
    return;
  }
  if (peepT === null) {
    peepIdle += dt;
    if (peepIdle >= peepWait) {
      peepT = 0;
    }
  } else {
    peepT += dt;
    if (peepT >= PEEP.closeAt + PEEP.close) {
      peepT = null;
      peepIdle = 0;
      peepWait = PEEP.againWait;
    }
  }
}

// His pose at time peepT: mound height scale, hole width, eye lift, pupil roll, blink.
function peepPose() {
  const none = { head: 0, slot: 0, eyesY: 0, roll: 0, eyes: false };
  if (peepT === null) {
    return none;
  }
  const t = peepT;
  const out75 = (u) => 1 - Math.pow(1 - constrain(u, 0, 1), 3);
  const inout = (u) => {
    u = constrain(u, 0, 1);
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  };
  const back = (u) => {
    // ease out with a ~10% overshoot: the tiny bounce
    u = constrain(u, 0, 1);
    const c1 = 1.70158;
    return 1 + (c1 + 1) * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
  };
  const slot = out75((t / PEEP.open) * 1.35); // the hole leads him slightly
  let head;
  if (t < PEEP.open) {
    head = (1 + PEEP.overshoot) * out75(t / PEEP.open);
  } else {
    head = 1 + PEEP.overshoot * (1 - inout((t - PEEP.open) / PEEP.settle));
  }
  const eyesY = (1 - back((t - PEEP.eyesAt) / PEEP.eyesDur)) * 70;
  let roll = PEEP.roll * out75((t - PEEP.rollUp[0]) / (PEEP.rollUp[1] - PEEP.rollUp[0]));
  if (t >= PEEP.rollDown[0]) {
    roll *= 1 - inout((t - PEEP.rollDown[0]) / (PEEP.rollDown[1] - PEEP.rollDown[0]));
  }
  let shrink = 1;
  if (t >= PEEP.closeAt) {
    shrink = 1 - Math.pow(constrain((t - PEEP.closeAt) / PEEP.close, 0, 1), 3);
  }
  const eyes = t >= PEEP.eyesAt && !PEEP.blinks.some(([a, b]) => t >= a && t < b);
  return { head: head * shrink, slot: slot * shrink, eyesY, roll, eyes };
}

function bottomBaseline() {
  const L = LINES[2].rest;
  const m = inkMetrics(WEIGHT_REST, WORD_REST, 0);
  const k = L.w / (m.left + m.right);
  return L.y + (m.cap / 2) * k;
}

// Smooth curve through points (Catmull-Rom as beziers).
function smoothPath(pts) {
  const path = new Path2D();
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(i + 2, pts.length - 1)];
    path.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
      p2[0], p2[1]);
  }
  path.closePath();
  return path;
}

// A dome with a flat bottom and rounded bottom corners.
function eyePath(e) {
  const r = 9;
  const path = new Path2D();
  path.moveTo(e.l, e.b - r);
  path.arcTo(e.l, e.b, e.l + r, e.b, r);
  path.lineTo(e.r - r, e.b);
  path.arcTo(e.r, e.b, e.r, e.b - r, r);
  path.ellipse((e.l + e.r) / 2, e.b - r, (e.r - e.l) / 2, e.h - r, 0, 0, Math.PI, true);
  path.closePath();
  return path;
}

function drawCritter() {
  const pose = peepPose();
  if (pose.head <= 0.001 && pose.slot <= 0.001) {
    return;
  }
  const base = bottomBaseline();
  ctx.save();
  ctx.translate(PEEP.cx, base);

  // The mound: grows out of the hole, as wide as the hole is open.
  const mound = smoothPath(PEEP.mound.map(([x, h]) => [x * pose.slot, -h * pose.head]));
  ctx.fillStyle = INK;
  ctx.fill(mound);

  if (pose.eyes && pose.head > 0.05) {
    ctx.save();
    ctx.clip(mound);
    // Eyes ride down with him when he ducks.
    ctx.translate(0, pose.eyesY + (1 - Math.min(pose.head, 1)) * 70);
    PEEP.eyes.forEach((e) => {
      const shape = eyePath(e);
      ctx.fillStyle = HIGHLIGHT;
      ctx.fill(shape);
      ctx.save();
      ctx.clip(shape);
      // Both pupils look the same way; the roll turns them clockwise round the eye.
      const ecx = (e.l + e.r) / 2;
      const ecy = e.b - e.h * 0.45;
      const c = Math.cos(pose.roll);
      const sn = Math.sin(pose.roll);
      const px = ecx + PEEP.look[0] * c - PEEP.look[1] * sn;
      const py = ecy + PEEP.look[0] * sn + PEEP.look[1] * c;
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(px, py, e.pr, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = HIGHLIGHT;
      ctx.beginPath();
      ctx.ellipse(px + 3, py - 9, 6.5, 4, -0.45, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = INK;
      ctx.lineWidth = DETAIL * 1.5;
      ctx.stroke(shape);
    });
    ctx.restore();
  }

  // The hole, seen edge-on, opening out from under him.
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineWidth = PEEP.bar;
  ctx.beginPath();
  ctx.moveTo(PEEP.mound[0][0] * pose.slot, 0);
  ctx.lineTo(PEEP.mound[PEEP.mound.length - 1][0] * pose.slot, 0);
  ctx.stroke();
  ctx.restore();
}

// ---------- hover + springs ----------

function updateHover() {
  hovered = inHoverZone((mouseX - VIEW.ox) / VIEW.s, (mouseY - VIEW.oy) / VIEW.s);
}

// Comp coords inside the hover zone (padded more on the way out).
function inHoverZone(mx, my) {
  const pad = hovered ? EXIT_PAD : ENTER_PAD;
  return mx > ZONE.x0 - pad && mx < ZONE.x1 + pad &&
    my > ZONE.y0 - pad && my < ZONE.y1 + pad;
}

function stepSprings(dt) {
  const target = hovered ? 1 : 0;
  const kicked = target !== stepSprings.lastTarget;
  stepSprings.lastTarget = target;
  const sub = 4;
  const h = dt / sub;
  LINES.forEach((L, i) => {
    const s = lineState[i];
    const k = L.stiffness;
    const c = 2 * DAMPING_RATIO * Math.sqrt(k);
    if (kicked) {
      s.v += KICK * Math.sqrt(k) * (target - s.p);
    }
    for (let n = 0; n < sub; n++) {
      s.v += (k * (target - s.p) - c * s.v) * h;
      s.p += s.v * h;
    }
  });
}

// ---------- type ----------

const measureCache = new Map();
function inkMetrics(weight, word, track) {
  const key = `${Math.round(weight)} ${word} ${track}`;
  if (!measureCache.has(key)) {
    setFont(ctx, weight, 100, track);
    const m = ctx.measureText(word);
    const cap = ctx.measureText('B').actualBoundingBoxAscent;
    measureCache.set(key, {
      left: m.actualBoundingBoxLeft,
      right: m.actualBoundingBoxRight,
      ascent: m.actualBoundingBoxAscent,
      descent: m.actualBoundingBoxDescent,
      cap,
    });
    setFont(ctx, weight, 100, 0);
  }
  return measureCache.get(key);
}

function setFont(g, weight, size, track) {
  g.font = `${Math.round(weight)} ${size}px ${FONT}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  if ('letterSpacing' in g) {
    g.letterSpacing = `${track * size}px`;
  }
}

// ----- 3D type geometry -----
// A word's glyphs at size 100 as Path2Ds, each with its own ink box, so every
// letter can move on its own. y is down, baseline at 0.
function buildWord(word, track) {
  const key = `${word} ${track}`;
  if (wordCache.has(key)) {
    return wordCache.get(key);
  }
  const f = glyphFont;
  const size = 100;
  const scale = size / f.unitsPerEm;
  const glyphs = f.stringToGlyphs(word);
  const out = [];
  let x = 0;
  glyphs.forEach((g, gi) => {
    const op = g.getPath(x, 0, size);
    const bb = op.getBoundingBox();
    const path = new Path2D();
    op.commands.forEach((c) => {
      if (c.type === 'M') {
        path.moveTo(c.x, c.y);
      } else if (c.type === 'L') {
        path.lineTo(c.x, c.y);
      } else if (c.type === 'Q') {
        path.quadraticCurveTo(c.x1, c.y1, c.x, c.y);
      } else if (c.type === 'C') {
        path.bezierCurveTo(c.x1, c.y1, c.x2, c.y2, c.x, c.y);
      } else if (c.type === 'Z') {
        path.closePath();
      }
    });
    if (op.commands.length) {
      out.push({ path, x1: bb.x1, x2: bb.x2, y1: bb.y1, y2: bb.y2, gx: (bb.x1 + bb.x2) / 2 });
    }
    x += g.advanceWidth * scale + track * size;
    if (gi < glyphs.length - 1) {
      x += f.getKerningValue(g, glyphs[gi + 1]) * scale;
    }
  });
  const minX = Math.min(...out.map((gl) => gl.x1));
  const maxX = Math.max(...out.map((gl) => gl.x2));
  const capHeight = (f.tables.os2.sCapHeight || f.unitsPerEm * 0.73) * scale;
  const wd = { glyphs: out, cx: (minX + maxX) / 2, cy: -capHeight / 2, w: maxX - minX };
  wordCache.set(key, wd);
  return wd;
}

// One glyph drawn into an off-screen canvas whose origin is the glyph's pivot
// (ink centre, cap middle), in comp units at scale k.
const spriteCanvases = new Map();
function glyphSprite(key, gl, k, pivotY, paint) {
  if (!spriteCanvases.has(key)) {
    spriteCanvases.set(key, document.createElement('canvas'));
  }
  const pad = STROKE + 4;
  const left = (gl.x1 - gl.gx) * k - pad;
  const right = (gl.x2 - gl.gx) * k + pad;
  const top = (gl.y1 - pivotY) * k - pad;
  const bottom = (gl.y2 - pivotY) * k + pad;
  const res = VIEW.s * pixelDensity();
  const cv = spriteCanvases.get(key);
  cv.width = Math.ceil((right - left) * res);
  cv.height = Math.ceil((bottom - top) * res);
  const g = cv.getContext('2d');
  paint(g, res * k, (-left - gl.gx * k) * res, (-top - pivotY * k) * res, res);
  return { img: cv, x: left, y: top, w: cv.width / res, h: cv.height / res };
}

function drawLine(L, pRaw, i, dt) {
  const p = Math.max(pRaw, 0);
  const a = L.rest;
  const b = L.blown;
  const x = lerp(a.x, b.x, pRaw);
  const y = lerp(a.y, b.y, pRaw);
  const rot = lerp(a.rot, b.rot, pRaw);
  const w = Math.max(lerp(a.w, b.w, pRaw), 50);

  // Hard cut from flat black "Bills" to the lit 3D "Paid", no colour fade.
  if (p < 0.03) {
    const m = inkMetrics(WEIGHT_REST, WORD_REST, 0);
    const size = (w / (m.left + m.right)) * 100;
    const k = size / 100;
    setFont(ctx, WEIGHT_REST, size, 0);
    const ox = -((m.right - m.left) / 2) * k;
    const oy = (m.cap / 2) * k;
    ctx.fillStyle = INK;
    const pose = i === 2 ? peepPose() : null;
    if (!pose || pose.head <= 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillText(WORD_REST, ox, oy);
      ctx.restore();
      return;
    }
    // The critter nudges the letters near him: they lift and tip away.
    for (let j = 0; j < WORD_REST.length; j++) {
      const before = ctx.measureText(WORD_REST.slice(0, j)).width;
      const cw = ctx.measureText(WORD_REST[j]).width;
      const charX = ox + before + cw / 2;
      const off = x + charX - PEEP.cx;
      const reach = Math.exp(-Math.pow(off / PEEP.nudgeReach, 2)) * Math.min(pose.head, 1.1);
      ctx.save();
      ctx.translate(x + charX, y + oy - PEEP.nudgeLift * reach);
      ctx.rotate(rot + Math.sign(off) * PEEP.nudgeTilt * reach);
      ctx.fillText(WORD_REST[j], -cw / 2, 0);
      ctx.restore();
    }
    return;
  }

  const wd = buildWord(WORD_BLOWN, TRACK_BLOWN);
  const k = w / wd.w;
  const depth = b.depth * p;

  // Per letter: where it sits, and its own turn towards the cursor.
  const letters = wd.glyphs.map((gl, j) => {
    const lx = (gl.gx - wd.cx) * k;
    const sx = x + lx * Math.cos(rot);
    const phase = i * 1.9 + j * 1.1;
    const wt = (RENDER ? simTime : millis() / 1000) * TWO_PI;
    const wob = Math.sin(wt / (WOBBLE_PERIOD * (1 + 0.13 * ((i + j) % 3))) + phase);
    const sy = y + lx * Math.sin(rot) + WOBBLE_BOB * Math.sin(wt / (WOBBLE_PERIOD * 0.8) + phase * 1.7);
    const st = letterState[i][j];
    const tx = cursor ? constrain((cursor.x - sx) / TILT_RANGE, -1, 1) : 0;
    const ty = cursor ? constrain((cursor.y - sy) / TILT_RANGE, -1, 1) : 0;
    if (FREEZE_P !== null) {
      st.tx = tx;
      st.ty = ty;
    } else {
      const kk = TILT_STIFF * Math.pow(1 - TILT_STAGGER, j) * (1 - i * 0.08);
      const cc = 2 * TILT_DAMPING * Math.sqrt(kk);
      for (let n = 0; n < 4; n++) {
        const h = dt / 4;
        st.vx += (kk * (tx - st.tx) - cc * st.vx) * h;
        st.vy += (kk * (ty - st.ty) - cc * st.vy) * h;
        st.tx += st.vx * h;
        st.ty += st.vy * h;
      }
    }
    // Leans its top towards the cursor; the extrusion swings away from it, so
    // you see the side of the letter turned away from you.
    const ang = rot + TILT_LEAN * st.tx + WOBBLE_TILT * wob;
    let ex = EX.x - TILT_TURN * st.tx;
    let ey = EX.y - TILT_TURN * st.ty;
    const el = Math.hypot(ex, ey) || 1;
    ex /= el;
    ey /= el;
    return { gl, j, sx, sy, ang, ex, ey };
  });

  // 1. Black solid behind every letter: its silhouette (glyph + stroke) stacked.
  letters.forEach((lt) => {
    const sil = glyphSprite(`s${i}-${lt.j}`, lt.gl, k, wd.cy, (g, sc, ox, oy) => {
      g.setTransform(sc, 0, 0, sc, ox, oy);
      g.fillStyle = INK;
      g.strokeStyle = INK;
      g.lineJoin = 'round';
      g.lineWidth = (STROKE * 2) / k;
      g.stroke(lt.gl.path);
      g.fill(lt.gl.path);
    });
    for (let d = depth; d > 0; d -= 1) {
      ctx.save();
      ctx.translate(lt.sx + lt.ex * d, lt.sy + lt.ey * d);
      ctx.rotate(lt.ang);
      ctx.drawImage(sil.img, sil.x, sil.y, sil.w, sil.h);
      ctx.restore();
    }
  });

  // 2. Faces: all strokes first, then all fills, so no stroke lands on a face.
  const facePass = (fn) => {
    letters.forEach((lt) => {
      ctx.save();
      ctx.translate(lt.sx, lt.sy);
      ctx.rotate(lt.ang);
      ctx.scale(k, k);
      ctx.translate(-lt.gl.gx, -wd.cy);
      fn(lt);
      ctx.restore();
    });
  };
  facePass((lt) => {
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.lineWidth = (STROKE * 2) / k;
    ctx.stroke(lt.gl.path);
  });
  facePass((lt) => {
    ctx.fillStyle = toneFor([0, 0, -1]);
    ctx.fill(lt.gl.path);
  });

  // 3. Flat white highlight on edges facing the light: the face minus itself
  // nudged away from the light, cut out off-screen.
  const away = [-LIGHT[0], -LIGHT[1]];
  const al = Math.hypot(away[0], away[1]);
  const hx = (away[0] / al) * TYPE_HIGHLIGHT;
  const hy = (away[1] / al) * TYPE_HIGHLIGHT;
  letters.forEach((lt) => {
    const c = Math.cos(lt.ang);
    const s = Math.sin(lt.ang);
    const nx = hx * c + hy * s;
    const ny = -hx * s + hy * c;
    const hl = glyphSprite(`h${i}-${lt.j}`, lt.gl, k, wd.cy, (g, sc, ox, oy, res) => {
      g.setTransform(sc, 0, 0, sc, ox, oy);
      g.fillStyle = HIGHLIGHT;
      g.fill(lt.gl.path);
      g.globalCompositeOperation = 'destination-out';
      g.setTransform(sc, 0, 0, sc, ox + nx * res, oy + ny * res);
      g.fill(lt.gl.path);
    });
    ctx.save();
    ctx.translate(lt.sx, lt.sy);
    ctx.rotate(lt.ang);
    ctx.drawImage(hl.img, hl.x, hl.y, hl.w, hl.h);
    ctx.restore();
  });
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
    // Tilt of the flip axis towards the viewer, so the edge always reads.
    tilt: random([-1, 1]) * random(0.35, 0.95),
    rollSpeed: random([-1, 1]) * random(0.5, 1.4),
    front: random() < 0.45,
  };
}

function stepCoins(dt) {
  // Coins are only thrown while hovering. Moving away stops new throws; coins
  // already in the air finish their arc and fall out.
  const throwing = hovered;
  if (!throwing) {
    coins = coins.filter((c) => c.age > 0);
  }
  const amountEl = document.getElementById('amount');
  const amount = RENDER ? renderAmount : (amountEl ? parseFloat(amountEl.value) : 0);
  const target = lerp(COINS_MIN, COINS_MAX, amount);
  if (throwing && !wasRaining) {
    // Opening burst: a handful chucked up together.
    const n = Math.round(target * BURST_SHARE);
    for (let i = 0; i < n; i++) {
      coins.push(spawnCoin(random(0, BURST_SPREAD)));
    }
    spawnClock = 0.5;
  }
  wasRaining = throwing;
  if (throwing) {
    spawnClock -= dt;
    while (spawnClock <= 0 && coins.length < target * 1.2) {
      coins.push(spawnCoin());
      spawnClock += (COIN_LIFE / target) * random(0.5, 1.5);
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

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function toneFor(normal) {
  const d = dot3(normal, LIGHT);
  if (d > LIT_HIGHLIGHT) {
    return HIGHLIGHT;
  }
  return d > LIT_SHADE ? YELLOW : SHADE;
}

function drawCoin(c) {
  const R = COIN_R * c.z;
  const T = R * COIN_THICK;
  const base = ctx.getTransform();

  // Orientation: flip about the coin's vertical axis, tilt that axis towards
  // the viewer, then roll in the picture plane. Viewer looks along +z.
  const cs = Math.cos(c.a);
  const ss = Math.sin(c.a);
  const ct = Math.cos(c.tilt);
  const st = Math.sin(c.tilt);
  const cr = Math.cos(c.roll);
  const sr = Math.sin(c.roll);
  const rot = (x, y, z) => {
    const x1 = x * cs + z * ss;
    const z1 = -x * ss + z * cs;
    const y2 = y * ct - z1 * st;
    const z2 = y * st + z1 * ct;
    return [x1 * cr - y2 * sr, x1 * sr + y2 * cr, z2];
  };
  const u = rot(1, 0, 0);
  const v = rot(0, 1, 0);
  const n = rot(0, 0, 1);
  const pt = (r, th, s) => [
    c.x + r * (Math.cos(th) * u[0] + Math.sin(th) * v[0]) + s * n[0],
    c.y + r * (Math.cos(th) * u[1] + Math.sin(th) * v[1]) + s * n[1],
  ];
  // Outward normal of a cylinder wall at angle th (flip for an inside wall).
  const wallNormal = (th, inside) => {
    const k = inside ? -1 : 1;
    return [0, 1, 2].map((i) => k * (Math.cos(th) * u[i] + Math.sin(th) * v[i]));
  };

  // Which face is towards us, and the face plane as a canvas transform.
  const sign = n[2] > 0 ? -1 : 1;           // -1: front face (s < 0) faces us
  const faceN = n.map((x) => x * sign);     // its outward normal
  const mirror = sign > 0 ? -1 : 1;         // keep the $ reading on the back face
  const planeAt = (s) => {
    ctx.setTransform(base.multiply(new DOMMatrix([
      u[0] * mirror, u[1] * mirror, v[0], v[1],
      c.x + s * n[0], c.y + s * n[1],
    ])));
  };
  const sFace = (sign * T) / 2;
  const sFloor = sFace - sign * R * COIN_SINK;
  const sTop = sFloor + sign * R * COIN_EMBOSS;

  // A cylinder wall of radius r between depths s0 and s1, drawn in flat tones.
  // Runs of the same tone are merged so there are no seams.
  const wall = (r, s0, s1, inside) => {
    const SEG = 72;
    let run = null;
    const flush = () => {
      if (!run) {
        return;
      }
      ctx.fillStyle = run.tone;
      ctx.beginPath();
      run.th.forEach((th, i) => {
        const p = pt(r, th, s0);
        if (i === 0) {
          ctx.moveTo(p[0], p[1]);
        } else {
          ctx.lineTo(p[0], p[1]);
        }
      });
      for (let i = run.th.length - 1; i >= 0; i--) {
        const p = pt(r, run.th[i], s1);
        ctx.lineTo(p[0], p[1]);
      }
      ctx.closePath();
      ctx.fill();
      run = null;
    };
    for (let k = 0; k < SEG; k++) {
      const th0 = (k / SEG) * TWO_PI;
      const th1 = ((k + 1) / SEG) * TWO_PI;
      const N = wallNormal((th0 + th1) / 2, inside);
      if (N[2] >= 0) {
        flush();
        continue;
      }
      const tone = toneFor(N);
      if (run && run.tone === tone) {
        run.th.push(th1);
      } else {
        flush();
        run = { tone, th: [th0, th1] };
      }
    }
    flush();
  };

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Silhouette: both rims, hull filled and stroked black = the outline.
  const rims = [];
  for (let i = 0; i < 64; i++) {
    const th = (i / 64) * TWO_PI;
    rims.push(pt(R, th, -T / 2), pt(R, th, T / 2));
  }
  polyPath(convexHull(rims), 0, 0);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = STROKE;
  ctx.stroke();

  // 2. Edge: lit in flat tones, with reeding strokes running across it.
  wall(R, -T / 2 * 0.999, T / 2 * 0.999, false);
  ctx.strokeStyle = INK;
  ctx.lineWidth = DETAIL;
  ctx.beginPath();
  for (let k = 0; k < COIN_REEDS; k++) {
    const th = ((k + 0.5) / COIN_REEDS) * TWO_PI;
    if (wallNormal(th, false)[2] < -0.12) {
      const a = pt(R, th, -T * 0.4);
      const b = pt(R, th, T * 0.4);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
  }
  ctx.stroke();

  if (Math.abs(n[2]) < 0.02) {
    ctx.setTransform(base);
    return;
  }

  // 3. Face: outer ring, raised band with a flat highlight on the lit side.
  const faceTone = dot3(faceN, LIGHT) > LIT_SHADE ? YELLOW : SHADE;
  const rIn = R * COIN_INNER;
  const rLip = rIn - STROKE;
  planeAt(sFace);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = faceTone;
  ctx.beginPath();
  ctx.arc(0, 0, R - STROKE, 0, TWO_PI);
  ctx.fill();
  if (dot3(faceN, LIGHT) > 0.3) {
    // Where the light sits, in the face's own 2D coordinates.
    const phi = Math.atan2(dot3(LIGHT, v), dot3(LIGHT, u) * mirror);
    const band = R - STROKE - rIn;
    const rMid = rIn + band / 2;
    ctx.strokeStyle = HIGHLIGHT;
    ctx.lineWidth = band * 0.36;
    ctx.beginPath();
    ctx.arc(0, 0, rMid, phi - 0.55, phi + 0.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, rMid, phi + 0.6, phi + 0.62);
    ctx.stroke();
  }

  // 4. Sunken field: clip to the lip, show the inside wall, then the floor.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, rLip, 0, TWO_PI);
  ctx.clip();
  ctx.setTransform(base);
  wall(rLip, sFace, sFloor, true);
  planeAt(sFloor);
  ctx.fillStyle = faceTone;
  ctx.beginPath();
  ctx.arc(0, 0, rLip, 0, TWO_PI);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = DETAIL;
  ctx.stroke();

  // 5. Embossed $: sides stacked from the floor up, then its lit top.
  if (document.fonts.check(`100px ${DOLLAR_FONT}`)) {
    const size = rLip * 1.75;
    ctx.font = `${size}px ${DOLLAR_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText('$');
    const oy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    const ox = (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
    const steps = Math.max(2, Math.ceil(R * COIN_EMBOSS));
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    ctx.lineWidth = DETAIL;
    for (let i = 0; i < steps; i++) {
      planeAt(lerp(sFloor, sTop, i / steps));
      ctx.fillText('$', ox, oy);
      ctx.strokeText('$', ox, oy);
    }
    planeAt(sTop);
    ctx.strokeText('$', ox, oy);
    ctx.fillStyle = faceTone;
    ctx.fillText('$', ox, oy);
  }
  ctx.restore();

  // 6. Lip ring over the edge of the recess.
  planeAt(sFace);
  ctx.strokeStyle = INK;
  ctx.lineWidth = STROKE;
  ctx.beginPath();
  ctx.arc(0, 0, rIn - STROKE / 2, 0, TWO_PI);
  ctx.stroke();
  ctx.setTransform(base);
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
  const cw = RENDER ? RENDER_W : windowWidth;
  const ch = RENDER ? RENDER_H : windowHeight;
  resizeCanvas(cw, ch);
  pixelDensity(RENDER ? RENDER_D : Math.min(window.devicePixelRatio || 1, 2));
  ctx = drawingContext;
  const s = Math.min(cw / W, ch / H);
  VIEW.s = s;
  VIEW.ox = (cw - W * s) / 2;
  VIEW.oy = (ch - H * s) / 2;
  VIEW.l = -VIEW.ox / s;
  VIEW.r = W + VIEW.ox / s;
  VIEW.t = -VIEW.oy / s;
  VIEW.b = H + VIEW.oy / s;
}

function windowResized() {
  if (RENDER) {
    return;
  }
  fitCanvas();
}
