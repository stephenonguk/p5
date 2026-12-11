// The Bills coin, on its own: a real 3D disc (outer ring, sunk field, embossed $,
// reeded edge) in flat toon tones, seen straight on. Plain canvas 2D, no p5.
// Taken from bills/sketch.js; Bills still has its own copy.
//
//   Coin.draw(ctx, coin, scale)
//   coin: { x, y, z, a, tilt, roll }  position in px; z = size (1 = 175 units);
//         a = flip angle, tilt = flip axis towards viewer, roll = in-plane spin.
//   scale: px per coin unit (Bills runs at about 0.45 on a laptop).
//   opts (optional): { line: 2 } thickens every line (for small coins),
//                    { reeds: 24 } sets how many reeds run round the edge.
//                    { flat: true } drops the lighting: one yellow, no highlights.
// Needs the "Pirata" font loaded for the $.

(function () {
  const COIN_R = 175;
  const COIN_INNER = 0.76;
  const COIN_THICK = 0.24;
  const COIN_SINK = 0.09;
  const COIN_EMBOSS = 0.06;
  const BASE_REEDS = 84;
  const BASE_DETAIL = 4;
  const BASE_STROKE = 12;
  const DOLLAR_FONT = 'Pirata';
  const INK = '#000';
  const YELLOW = '#E4F222';
  const SHADE = '#AFBA00';
  const HIGHLIGHT = '#FFFFFF';
  const LIT_HIGHLIGHT = 0.8;
  const LIT_SHADE = 0.12;
  const TWO_PI = Math.PI * 2;
  const LIGHT = (() => {
    const v = [-0.5, -0.65, -0.57];
    const l = Math.hypot(v[0], v[1], v[2]);
    return v.map((x) => x / l);
  })();

  const lerp = (a, b, t) => a + (b - a) * t;
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function toneFor(normal) {
    const d = dot3(normal, LIGHT);
    if (d > LIT_HIGHLIGHT) {
      return HIGHLIGHT;
    }
    return d > LIT_SHADE ? YELLOW : SHADE;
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

  function draw(ctx, coin, scale, opts) {
    ctx.save();
    ctx.translate(coin.x, coin.y);
    ctx.scale(scale, scale);
    const c = { x: 0, y: 0, z: coin.z, a: coin.a, tilt: coin.tilt, roll: coin.roll };
    drawUnit(ctx, c, opts || {});
    ctx.restore();
  }

  function drawUnit(ctx, c, opts) {
    // Line weights and reed count for this coin (thicker for small coins).
    const STROKE = BASE_STROKE * (opts.line || 1);
    const DETAIL = BASE_DETAIL * (opts.line || 1);
    const COIN_REEDS = opts.reeds || BASE_REEDS;
    const R = COIN_R * c.z;
    const T = R * COIN_THICK;
    const base = ctx.getTransform();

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
    const wallNormal = (th, inside) => {
      const k = inside ? -1 : 1;
      return [0, 1, 2].map((i) => k * (Math.cos(th) * u[i] + Math.sin(th) * v[i]));
    };

    const sign = n[2] > 0 ? -1 : 1;
    const faceN = n.map((x) => x * sign);
    const mirror = sign > 0 ? -1 : 1;
    const planeAt = (s) => {
      ctx.setTransform(base.multiply(new DOMMatrix([
        u[0] * mirror, u[1] * mirror, v[0], v[1],
        c.x + s * n[0], c.y + s * n[1],
      ])));
    };
    const sFace = (sign * T) / 2;
    const sFloor = sFace - sign * R * COIN_SINK;
    const sTop = sFloor + sign * R * COIN_EMBOSS;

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
        const tone = opts.flat ? YELLOW : toneFor(N);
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

    // 1. Silhouette.
    const rims = [];
    for (let i = 0; i < 64; i++) {
      const th = (i / 64) * TWO_PI;
      rims.push(pt(R, th, -T / 2), pt(R, th, T / 2));
    }
    const hull = convexHull(rims);
    ctx.beginPath();
    hull.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = STROKE;
    ctx.stroke();

    // 2. Edge with reeding.
    wall(R, (-T / 2) * 0.999, (T / 2) * 0.999, false);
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

    // 3. Face ring with a flat highlight on the lit side.
    const faceTone = opts.flat || dot3(faceN, LIGHT) > LIT_SHADE ? YELLOW : SHADE;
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
    if (!opts.flat && dot3(faceN, LIGHT) > 0.3) {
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

    // 4. Sunken field.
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

    // 5. Embossed $.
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

    // 6. Lip ring.
    planeAt(sFace);
    ctx.strokeStyle = INK;
    ctx.lineWidth = STROKE;
    ctx.beginPath();
    ctx.arc(0, 0, rIn - STROKE / 2, 0, TWO_PI);
    ctx.stroke();
    ctx.setTransform(base);
  }

  window.Coin = { draw, R: COIN_R };
})();
