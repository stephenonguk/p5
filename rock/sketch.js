// Ramp Rock: the concrete Ramp logo built in Blender (logo_concrete_v3.blend),
// baked to a GLB (colour + normal maps), pre-broken into 46 chunks
// (fracture_glb.py) and shown with three.js. Rapier does the physics.
// Drag to turn it round, scroll or pinch to zoom, click or tap to chip at it:
// about 15 hits brings it down, and one more tap rebuilds it.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';
import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js';

const BG = 0xF9F8F5; // Surface Gray

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap; // soft-edged, no hard slivers
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
// Soft studio reflections, a touch of grey bounce, like the Blender render.
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 200);

// Key light high in the sky behind the camera, off to the right, so the
// shadow falls behind the stone and a little to the left. It stays put when you turn
// the view.
const key = new THREE.DirectionalLight(0xffffff, 2.3);
const KEY_ELEV = THREE.MathUtils.degToRad(58); // height of the light
const KEY_SWING = THREE.MathUtils.degToRad(35); // a little to the camera's right
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); // lower res blurs wider
key.shadow.radius = 24;
key.shadow.blurSamples = 25;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 80 });
scene.add(key);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9d9d9a, 0.45));

// Floor that only shows the shadow, so the stone sits on the page colour.
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.ShadowMaterial({ opacity: 0.12 }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// Contact shadow: the stone seen from below as a dark silhouette, blurred,
// laid on the floor. Soft ambient grounding that doesn't depend on the light.
const CS = { size: 16, res: 512, height: 2.2, blur: 3.2, darkness: 2.2, opacity: 0.32 };
const csGroup = new THREE.Group();
scene.add(csGroup);
const csTarget = new THREE.WebGLRenderTarget(CS.res, CS.res);
csTarget.texture.generateMipmaps = false;
const csBlurTarget = new THREE.WebGLRenderTarget(CS.res, CS.res);
csBlurTarget.texture.generateMipmaps = false;
const csPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(CS.size, CS.size).rotateX(Math.PI / 2),
  new THREE.MeshBasicMaterial({ map: csTarget.texture, opacity: CS.opacity, transparent: true, depthWrite: false }),
);
csPlane.renderOrder = 1;
csPlane.scale.y = -1;
csPlane.position.y = 0.002;
csGroup.add(csPlane);
const csBlurPlane = new THREE.Mesh(csPlane.geometry);
csBlurPlane.visible = false;
csGroup.add(csBlurPlane);
const csCam = new THREE.OrthographicCamera(-CS.size / 2, CS.size / 2, CS.size / 2, -CS.size / 2, 0, CS.height);
csCam.rotation.x = Math.PI / 2; // look up from the floor
csGroup.add(csCam);
const csDepth = new THREE.MeshDepthMaterial();
csDepth.userData.darkness = { value: CS.darkness };
csDepth.onBeforeCompile = (sh) => {
  sh.uniforms.darkness = csDepth.userData.darkness;
  sh.fragmentShader = 'uniform float darkness;\n' + sh.fragmentShader.replace(
    'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
    'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );',
  );
};
csDepth.depthTest = false;
csDepth.depthWrite = false;
const hBlur = new THREE.ShaderMaterial(HorizontalBlurShader);
const vBlur = new THREE.ShaderMaterial(VerticalBlurShader);
hBlur.depthTest = vBlur.depthTest = false;

function blurShadow(amount) {
  csBlurPlane.visible = true;
  csBlurPlane.material = hBlur;
  hBlur.uniforms.tDiffuse.value = csTarget.texture;
  hBlur.uniforms.h.value = amount / 256;
  renderer.setRenderTarget(csBlurTarget);
  renderer.render(csBlurPlane, csCam);
  csBlurPlane.material = vBlur;
  vBlur.uniforms.tDiffuse.value = csBlurTarget.texture;
  vBlur.uniforms.v.value = amount / 256;
  renderer.setRenderTarget(csTarget);
  renderer.render(csBlurPlane, csCam);
  csBlurPlane.visible = false;
}

// Drawn once at rest; redrawn every frame while chunks are moving.
function bakeContactShadow() {
  const bg = scene.background;
  scene.background = null;
  floor.visible = false;
  csPlane.visible = false;
  fx.visible = false; // dust doesn't cast a contact shadow
  scene.overrideMaterial = csDepth;
  const clear = renderer.getClearAlpha();
  renderer.setClearAlpha(0);
  renderer.setRenderTarget(csTarget);
  renderer.clear();
  renderer.render(scene, csCam);
  scene.overrideMaterial = null;
  blurShadow(CS.blur);
  blurShadow(CS.blur * 0.4); // second, finer pass smooths the banding
  renderer.setRenderTarget(null);
  renderer.setClearAlpha(clear);
  scene.background = bg;
  floor.visible = true;
  csPlane.visible = true;
  fx.visible = true;
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.maxPolarAngle = Math.PI * 0.49; // never under the floor
controls.minDistance = 8;
controls.maxDistance = 45;


// ---------------------------------------------------------------- breaking

const HITS_TO_BREAK = 15;   // the 15th hit brings the whole thing down
const GRAVITY = 22;         // a bit more than real, so it falls with weight
const BREAK_AT = [0.9, 1.4];  // damage a chunk takes before it drops out (sized for 15 hits)
const BASE_BREAK = 1.9;     // chunks on the floor are tougher
const SPLASH = 1.7;         // a hit also hurts chunks this close (units)
const NUDGE = 0.035;        // how far a hit knocks a chunk back: opens the cracks
const MAX_SHARDS = 120;

const fx = new THREE.Group(); // dust and shards
scene.add(fx);

let world;
const chunks = [];     // { obj, body, home, homeQ, off, rot, dmg, breakAt, loose, nb, grounded, mats }
let hits = 0;
let state = 'loading'; // 'intact' | 'broken' | 'rebuilding'
let unsettled = false; // anything off home, so the contact shadow is redrawn
let shake = 0;
const shards = [];
const dust = [];

// Soft round dust puff texture.
const dustTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const shardGeo = new THREE.IcosahedronGeometry(1, 0);
const shardMat = new THREE.MeshStandardMaterial({ color: 0xb4b4b1, roughness: 0.95, flatShading: true });
const TINT = new THREE.Color(0x8f8f8c); // colour a chunk darkens toward as it weakens

const v3 = () => new THREE.Vector3();
const rand = (a, b) => a + Math.random() * (b - a);

Promise.all([
  RAPIER.init(),
  new GLTFLoader().loadAsync('logo_concrete_chunks.glb'),
]).then(([, gltf]) => {
  world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = 1 / 60;
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(60, 0.5, 60).setTranslation(0, -0.5, 0).setFriction(0.9).setRestitution(0.05),
  );

  // Centre the whole stone on the floor.
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const c = box.getCenter(v3());
  const shift = new THREE.Vector3(-c.x, -box.min.y, -c.z);
  const byName = {};
  for (const node of [...gltf.scene.children]) {
    const obj = node;
    obj.position.add(shift);
    scene.add(obj);
    const mats = [];
    const pts = [];
    obj.updateMatrixWorld(true);
    const inv = obj.matrixWorld.clone().invert();
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      // Own copy of the material so each chunk can darken on its own.
      o.material = o.material.clone();
      o.material.envMapIntensity = 0.5;
      if (o.material.name === 'inside') roughCut(o.material);
      o.material.userData.base = o.material.color.clone();
      mats.push(o.material);
      o.userData.chunk = chunks.length;
      const pos = o.geometry.attributes.position;
      const m = inv.clone().multiply(o.matrixWorld);
      const step = Math.max(1, Math.floor(pos.count / 400)); // enough for a hull
      for (let i = 0; i < pos.count; i += step) {
        const p = v3().fromBufferAttribute(pos, i).applyMatrix4(m);
        pts.push(p.x, p.y, p.z);
      }
    });
    const wb = new THREE.Box3().setFromObject(obj);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(obj.position.x, obj.position.y, obj.position.z),
    );
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
    if (desc) world.createCollider(desc.setDensity(2.2).setFriction(0.8).setRestitution(0.08), body);
    byName[obj.name] = chunks.length;
    chunks.push({
      obj, body, mats,
      home: obj.position.clone(),
      homeQ: obj.quaternion.clone(),
      off: v3(), rot: v3(),
      dmg: 0, breakAt: 0, loose: false,
      nb: [],
      grounded: wb.min.y < 0.12,
    });
  }
  // Neighbours: chunks that share a cut face have vertices in the same spot.
  // Bucket every vertex on a small grid and link chunks that share a bucket.
  const CELL = 0.04;
  const grid = new Map();
  chunks.forEach((ch, i) => {
    ch.obj.updateMatrixWorld(true);
    ch.obj.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position;
      const p = v3();
      for (let k = 0; k < pos.count; k++) {
        p.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld);
        const key = `${Math.round(p.x / CELL)},${Math.round(p.y / CELL)},${Math.round(p.z / CELL)}`;
        let set = grid.get(key);
        if (!set) grid.set(key, (set = new Set()));
        set.add(i);
      }
    });
  });
  const link = new Map(); // "i,j" -> shared buckets
  for (const set of grid.values()) {
    if (set.size < 2) continue;
    const a = [...set];
    for (let x = 0; x < a.length; x++) for (let y = x + 1; y < a.length; y++) {
      const k = a[x] < a[y] ? `${a[x]},${a[y]}` : `${a[y]},${a[x]}`;
      link.set(k, (link.get(k) || 0) + 1);
    }
  }
  for (const [k, n] of link) {
    if (n < 6) continue; // a few stray verts isn't a shared face
    const [i, j] = k.split(',').map(Number);
    chunks[i].nb.push(j);
    chunks[j].nb.push(i);
  }
  resetDamage();

  const h = box.max.y - box.min.y;
  controls.target.set(0, h * 0.45, 0);
  // Opening framing, pulled back so the stone fills about 65% of what it did.
  // Front on, eye level with a touch of height.
  const SHOT = 1 / 0.65;
  const dist = h * 2.85 * SHOT;
  const camAz = 0; // straight on
  const camEl = THREE.MathUtils.degToRad(5); // looking a hair down
  camera.position.set(
    Math.sin(camAz) * Math.cos(camEl) * dist,
    h * 0.45 + Math.sin(camEl) * dist,
    Math.cos(camAz) * Math.cos(camEl) * dist,
  );
  key.target.position.set(0, h * 0.3, 0);
  scene.add(key.target);
  controls.update();
  placeKey();
  bakeContactShadow();
  state = 'intact';
  document.getElementById('load').style.opacity = 0;
  window.ready = true;
});

// Cut faces: plain grey from Blender, turned into broken concrete here:
// stones (aggregate) in a mix of greys and warm tones set in a sandy matrix,
// with air-bubble pits, and a bump so it all catches the light. Built from the
// chunk's own coordinates, so every face of it lines up.
const CUT_GLSL = `
varying vec3 vCutPos;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 h33(vec3 p) { return vec3(h3(p), h3(p + 19.19), h3(p + 47.7)); }
float n3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Nearest cell point: distance and that cell's id.
vec2 vor(vec3 x, out vec3 cid) {
  vec3 i = floor(x); vec3 f = fract(x); float best = 9.0; cid = i;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int xx = -1; xx <= 1; xx++) {
    vec3 g = vec3(float(xx), float(y), float(z));
    vec3 o = h33(i + g);
    float d = length(g + o - f);
    if (d < best) { best = d; cid = i + g; }
  }
  return vec2(best, h3(cid));
}
// Colour and height of the broken surface at p.
void cutSurf(vec3 p, inout vec3 col, out float hgt) {
  vec3 base = col;
  float blot = n3(p * 2.5) * 0.6 + n3(p * 7.0) * 0.4;
  float sand = n3(p * 28.0) * 0.6 + n3(p * 55.0) * 0.4;
  col = base * (0.84 + 0.2 * blot + 0.1 * (sand - 0.5));
  hgt = 0.0;
  // Aggregate: about half the cells hold a stone, each its own size and colour.
  vec3 cid;
  vec3 warp = vec3(n3(p * 3.0), n3(p * 3.0 + 11.0), n3(p * 3.0 + 23.0)) - 0.5;
  vec2 v = vor(p * 6.5 + warp * 1.1, cid);
  // Lumpy, angular-ish edges rather than neat circles.
  v.x *= 0.8 + 0.45 * n3(p * 26.0 + cid * 1.7);
  float r = 0.38 + 0.22 * h3(cid + 3.1);
  if (v.y > 0.22) {
    float k = h3(cid + 9.7);
    vec3 stone = k < 0.3 ? vec3(0.22, 0.22, 0.22) : k < 0.55 ? vec3(0.42, 0.36, 0.29)
               : k < 0.8 ? vec3(0.62, 0.6, 0.56) : vec3(0.3, 0.27, 0.24);
    stone *= 0.92 + 0.16 * n3(p * 18.0 + cid);
    float in_ = 1.0 - smoothstep(r - 0.03, r, v.x);
    float rim = smoothstep(r - 0.06, r - 0.02, v.x) * in_;
    col = mix(col, stone, in_);
    col *= 1.0 - 0.35 * rim;               // a dark line where stone meets mortar
    hgt += in_ * (0.5 + 0.3 * (1.0 - v.x / r)); // stones stand proud
  }
  // Air bubbles: small round pits, darker inside.
  vec3 bid;
  vec2 b = vor(p * 24.0, bid);
  if (b.y > 0.8) {
    float br = 0.16 + 0.12 * h3(bid + 5.0);
    float pit = 1.0 - smoothstep(br - 0.05, br, b.x);
    col *= 1.0 - 0.35 * pit;
    hgt -= pit * 0.5;
  }
}
`;
const CUT_BUMP = 0.005; // how deep the bump reads

function roughCut(mat) {
  mat.flatShading = true;
  mat.color.set(0xc6c4be); // mortar
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCutPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + CUT_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
float cutH;
{ vec3 c = diffuseColor.rgb; cutSurf(vCutPos, c, cutH); diffuseColor.rgb = c; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // Bump from the height: tilt the normal by how the height changes on screen.
  vec3 sp = -vViewPosition;
  vec3 dx = dFdx(sp), dy = dFdy(sp);
  float hx = dFdx(cutH), hy = dFdy(cutH);
  vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
  float det = dot(dx, r1);
  vec3 grad = sign(det) * (hx * r1 + hy * r2) * ${CUT_BUMP.toFixed(4)} * 40.0;
  normal = normalize(abs(det) * normal - grad);
}`);
  };
}

function resetDamage() {
  hits = 0;
  for (const ch of chunks) {
    ch.dmg = 0;
    ch.loose = false;
    ch.off.set(0, 0, 0);
    ch.rot.set(0, 0, 0);
    ch.breakAt = ch.grounded ? BASE_BREAK : rand(BREAK_AT[0], BREAK_AT[1]);
    for (const m of ch.mats) m.color.copy(m.userData.base);
  }
}

// ---------------------------------------------------------------- hitting

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const meshes = () => chunks.flatMap((ch) => { const a = []; ch.obj.traverse((o) => o.isMesh && a.push(o)); return a; });
let meshList = null;

function pick(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  meshList ||= meshes();
  return ray.intersectObjects(meshList, false)[0] || null;
}

let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || state === 'loading') return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const quick = performance.now() - down.t < 400;
  down = null;
  if (moved > 6 || !quick) return; // that was a drag
  if (state !== 'intact' && state !== 'broken') return;
  const hit = pick(e);
  if (hit) strike(hit, ray.ray.direction.clone());
});
// Crosshair over the stone, grab hand elsewhere.
let hoverQueued = false;
renderer.domElement.addEventListener('pointermove', (e) => {
  if (down || hoverQueued) return;
  hoverQueued = true;
  requestAnimationFrame(() => {
    hoverQueued = false;
    const over = (state === 'intact' || state === 'broken') && pick(e);
    renderer.domElement.style.cursor = over ? 'crosshair' : '';
  });
});

function strike(hit, dir) {
  const ch = chunks[hit.object.userData.chunk];
  const p = hit.point;
  const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  spray(p, n, dir);
  shake = Math.min(shake + 0.07, 0.14);
  unsettled = true;

  if (ch.loose) { // already down: just knock it about
    const m = ch.body.mass();
    ch.body.applyImpulseAtPoint(dir.clone().multiplyScalar(m * 3), p, true);
    return;
  }
  hits++;
  if (hits >= HITS_TO_BREAK) return collapse(p, dir);

  // Damage: the chunk hit, and less for those around it.
  chunks.forEach((o, i) => {
    if (o.loose) return;
    const d = o.obj.position.distanceTo(p);
    const k = o === ch ? 1 : Math.max(0, 1 - d / SPLASH) * 0.55;
    if (k <= 0) return;
    o.dmg += k;
    // Knocked back a touch, so the cracks open up as it weakens.
    o.off.addScaledVector(dir, NUDGE * k * rand(0.7, 1.3));
    o.rot.x += rand(-1, 1) * 0.02 * k;
    o.rot.y += rand(-1, 1) * 0.02 * k;
    o.rot.z += rand(-1, 1) * 0.02 * k;
    const w = Math.min(1, o.dmg / o.breakAt);
    for (const m of o.mats) m.color.copy(m.userData.base).lerp(TINT, w * w * 0.55);
    if (o.dmg >= o.breakAt) release(i, dir, p);
  });
  dropUnsupported(dir, p);
}

function release(i, dir, p, kick = 1) {
  const ch = chunks[i];
  if (ch.loose) return;
  ch.loose = true;
  const b = ch.body;
  b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
  const m = b.mass();
  const away = ch.obj.position.clone().sub(p).normalize();
  const imp = dir.clone().multiplyScalar(2.2).add(away.multiplyScalar(1.6)).add(new THREE.Vector3(0, 1.2, 0));
  b.applyImpulse(imp.multiplyScalar(m * kick), true);
  b.applyTorqueImpulse({ x: rand(-1, 1) * m * 0.6 * kick, y: rand(-1, 1) * m * 0.6 * kick, z: rand(-1, 1) * m * 0.6 * kick }, true);
}

// Anything no longer joined to a chunk on the floor falls.
function dropUnsupported(dir, p) {
  const held = new Set();
  const queue = [];
  chunks.forEach((ch, i) => { if (!ch.loose && ch.grounded) { held.add(i); queue.push(i); } });
  while (queue.length) {
    const i = queue.pop();
    for (const j of chunks[i].nb) {
      if (!held.has(j) && !chunks[j].loose) { held.add(j); queue.push(j); }
    }
  }
  chunks.forEach((ch, i) => { if (!ch.loose && !held.has(i)) release(i, dir, p, 0.25); });
}

const REBUILD_AFTER = 4; // seconds lying in pieces before it puts itself back
let brokenT = 0;
function collapse(p, dir) {
  // Everything goes: knocked outward from the middle so it spreads across
  // the floor rather than heaping up.
  const mid = new THREE.Vector3(0, p.y * 0.5, 0);
  chunks.forEach((ch, i) => {
    release(i, dir, p, 0.6);
    const b = ch.body;
    const out = ch.obj.position.clone().sub(mid).setY(0).normalize();
    const m = b.mass();
    b.applyImpulse(out.multiplyScalar(m * rand(2.5, 4.5)).add(new THREE.Vector3(0, m * rand(0.5, 2), 0)), true);
  });
  shake = 0.3;
  state = 'broken';
  brokenT = 0;
}

// ---------------------------------------------------------------- rebuilding

let rebuildT = 0;
function rebuild() {
  state = 'rebuilding';
  rebuildT = 0;
  for (const ch of chunks) {
    ch.from = ch.obj.position.clone();
    ch.fromQ = ch.obj.quaternion.clone();
    ch.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    ch.delay = ch.home.y * 0.12 + Math.random() * 0.2; // bottom first, then up
  }
  for (const s of shards) s.life = Math.min(s.life, 0.4);
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function stepRebuild(dt) {
  rebuildT += dt;
  let done = true;
  for (const ch of chunks) {
    const t = Math.min(1, Math.max(0, (rebuildT - ch.delay) / 1.7));
    if (t < 1) done = false;
    const e = ease(t);
    const pos = ch.from.clone().lerp(ch.home, e);
    pos.y += Math.sin(Math.PI * e) * 0.8; // little arc up and in
    const q = ch.fromQ.clone().slerp(ch.homeQ, e);
    ch.body.setNextKinematicTranslation(pos);
    ch.body.setNextKinematicRotation(q);
  }
  if (done) {
    resetDamage();
    state = 'intact';
    renderer.domElement.style.cursor = '';
  }
}

// ---------------------------------------------------------------- effects

function spray(p, n, dir) {
  // Shards: little chips that fly off the face and bounce.
  const out = n.clone().multiplyScalar(-Math.sign(n.dot(dir)) || 1); // face pointing at you
  const count = 7;
  for (let i = 0; i < count; i++) {
    if (shards.length >= MAX_SHARDS) {
      const old = shards.shift();
      fx.remove(old.mesh);
      world.removeRigidBody(old.body);
    }
    const r = rand(0.04, 0.12);
    const mesh = new THREE.Mesh(shardGeo, shardMat);
    mesh.scale.set(r * rand(0.7, 1.3), r * rand(0.6, 1.1), r * rand(0.7, 1.3));
    mesh.castShadow = true;
    fx.add(mesh);
    const start = p.clone().addScaledVector(out, 0.08);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(start.x, start.y, start.z).setLinearDamping(0.1).setAngularDamping(0.3),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(r * 0.8).setDensity(2.2).setRestitution(0.3).setFriction(0.7), body);
    const v = out.clone().multiplyScalar(rand(3, 6))
      .add(new THREE.Vector3(rand(-2.5, 2.5), rand(1, 4.5), rand(-2.5, 2.5)));
    body.setLinvel(v, true);
    body.setAngvel({ x: rand(-15, 15), y: rand(-15, 15), z: rand(-15, 15) }, true);
    shards.push({ mesh, body, life: rand(3, 4.5), r });
  }
  // Dust: a soft puff off the face.
  for (let i = 0; i < 12; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dustTex, color: 0xd9d9d5, transparent: true, depthWrite: false, opacity: 0,
    }));
    s.position.copy(p).addScaledVector(out, 0.1);
    fx.add(s);
    const v = out.clone().multiplyScalar(rand(0.8, 2.4))
      .add(new THREE.Vector3(rand(-1, 1), rand(-0.2, 1.2), rand(-1, 1)).multiplyScalar(0.9));
    dust.push({ s, v, t: 0, life: rand(0.9, 1.6), size: rand(0.35, 0.8) });
  }
}

function stepEffects(dt) {
  for (let i = shards.length - 1; i >= 0; i--) {
    const sh = shards[i];
    sh.life -= dt;
    const t = sh.body.translation();
    sh.mesh.position.set(t.x, t.y, t.z);
    const q = sh.body.rotation();
    sh.mesh.quaternion.set(q.x, q.y, q.z, q.w);
    if (sh.life < 0.4) sh.mesh.scale.multiplyScalar(Math.max(0, 1 - dt / Math.max(sh.life, 0.01)));
    if (sh.life <= 0) {
      fx.remove(sh.mesh);
      world.removeRigidBody(sh.body);
      shards.splice(i, 1);
    }
  }
  for (let i = dust.length - 1; i >= 0; i--) {
    const d = dust[i];
    d.t += dt;
    const u = d.t / d.life;
    d.v.multiplyScalar(Math.exp(-3.2 * dt));
    d.v.y += 0.25 * dt; // drifts up a little
    d.s.position.addScaledVector(d.v, dt);
    const sz = d.size * (0.5 + 1.6 * (1 - Math.pow(1 - u, 2)));
    d.s.scale.set(sz, sz, sz);
    d.s.material.opacity = 0.55 * Math.min(1, u * 8) * (1 - u);
    if (u >= 1) {
      fx.remove(d.s);
      d.s.material.dispose();
      dust.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- loop

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

function placeKey() {
  const t = key.target.position;
  const az = Math.atan2(camera.position.x - t.x, camera.position.z - t.z) + KEY_SWING;
  const d = 30;
  key.position.set(
    t.x + Math.sin(az) * Math.cos(KEY_ELEV) * d,
    t.y + Math.sin(KEY_ELEV) * d,
    t.z + Math.cos(az) * Math.cos(KEY_ELEV) * d,
  );
}

const clock = new THREE.Clock();
const shakeOff = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
let acc = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  camera.position.sub(shakeOff);
  controls.update();

  if (world && state !== 'loading') {
    if (state === 'broken' && (brokenT += dt) > REBUILD_AFTER) rebuild();
    if (state === 'rebuilding') stepRebuild(dt);
    else {
      // Loosened chunks sit a little off home.
      for (const ch of chunks) {
        if (ch.loose) continue;
        ch.body.setNextKinematicTranslation(ch.home.clone().add(ch.off));
        tmpQ.setFromEuler(tmpE.set(ch.rot.x, ch.rot.y, ch.rot.z)).premultiply(ch.homeQ);
        ch.body.setNextKinematicRotation(tmpQ);
      }
    }
    acc += dt;
    while (acc >= world.timestep) {
      world.step();
      acc -= world.timestep;
    }
    for (const ch of chunks) {
      const t = ch.body.translation();
      ch.obj.position.set(t.x, t.y, t.z);
      const q = ch.body.rotation();
      ch.obj.quaternion.set(q.x, q.y, q.z, q.w);
    }
    stepEffects(dt);
    if (unsettled) bakeContactShadow();
    if (state === 'intact' && hits === 0 && !shards.length && !dust.length) unsettled = false;
  }

  // Camera shake on a hit, decaying fast.
  shake *= Math.exp(-9 * dt);
  shakeOff.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shake);
  camera.position.add(shakeOff);
  renderer.render(scene, camera);
});

window.rockState = () => ({ state, hits, loose: chunks.filter((c) => c.loose).length, chunks: chunks.length, shards: shards.length });
window.rockAim = () => {
  // Debug/test: screen points of chunks still standing.
  const r = renderer.domElement.getBoundingClientRect();
  return chunks.filter((c) => !c.loose).map((c) => {
    const p = c.obj.position.clone().project(camera);
    return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height];
  });
};
