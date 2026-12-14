/* Scroll-driven 3D hero: a yellowed headlight is restored, flies back into the car, lights up,
   and the car drives toward the viewer.
   Model: "Ford Mustang Gt 500 With pro Rig FOR FREE!" by NoOb StUfFs — CC BY 4.0 (credited in footer). */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const root = document.getElementById("hero3d");
const stage = root.querySelector(".h3-stage");
const canvas = root.querySelector("canvas");
const caps = [...root.querySelectorAll("[data-show]")];
const MODEL = "assets/3d/mustang.glb";

// Driver-side headlight: which materials make it up, and the box (world space) that contains it.
const HL_MATS = new Set(["Material.003", "window.001", "right_front_light", "foglight_l", "indicator_lr"]);
const HL_BOX = new THREE.Box3(new THREE.Vector3(0.3, 0.6, 3.2), new THREE.Vector3(1.2, 1.1, 4.3));
const LIGHT_MATS = new Set(["right_front_light", "foglight_l"]);

/* ---------- helpers ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function radialTexture(stops) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  stops.forEach(([o, col]) => grd.addColorStop(o, col));
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* The Sketchfab export leaves the hood and left door in Blender's Z-up space while the rest of
   the rig is already in world space. Bake every skinned part into a plain mesh in world space. */
function fixRig(scene) {
  const skinned = [];
  scene.traverse((o) => o.isSkinnedMesh && skinned.push(o));
  const zUp = new THREE.Matrix4().makeTranslation(0, 0.83, 0).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
  for (const o of skinned) {
    const bone = o.skeleton.bones[o.geometry.attributes.skinIndex.getX(0)].name;
    const geo = o.geometry.clone();
    geo.deleteAttribute("skinIndex");
    geo.deleteAttribute("skinWeight");
    if (/hood|left_door/.test(bone)) geo.applyMatrix4(zUp);
    const m = new THREE.Mesh(geo, o.material);
    m.name = o.name;
    o.parent.remove(o);
    scene.add(m);
  }
}

/* Split triangles of `mesh` whose centroid lies in `box` into a new world-space geometry. */
function carve(mesh, box) {
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const pos = src.attributes.position, M = mesh.matrixWorld;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const inside = [], outside = [];
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i).applyMatrix4(M);
    b.fromBufferAttribute(pos, i + 1).applyMatrix4(M);
    c.fromBufferAttribute(pos, i + 2).applyMatrix4(M);
    (box.containsPoint(a.add(b).add(c).divideScalar(3)) ? inside : outside).push(i, i + 1, i + 2);
  }
  if (!inside.length) return null;
  mesh.geometry = pick(src, outside);
  return pick(src, inside).applyMatrix4(M);
}

/* New non-indexed geometry holding only the listed vertices of `src`. */
function pick(src, verts) {
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(src.attributes)) {
    const n = attr.itemSize, arr = new attr.array.constructor(verts.length * n);
    verts.forEach((v, i) => { for (let k = 0; k < n; k++) arr[i * n + k] = attr.array[v * n + k]; });
    out.setAttribute(name, new THREE.BufferAttribute(arr, n, attr.normalized));
  }
  return out;
}

/* ---------- haze (oxidation) shader on the lens ---------- */
const hazeShader = {
  uniforms: { uWipe: { value: 0 }, uHaze: { value: 1 }, uMin: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2(1, 1) } },
  vertexShader: /* glsl */ `
    uniform vec2 uMin, uSize;
    varying vec2 vUv; varying vec3 vN; varying vec3 vView;
    void main(){
      vUv = (position.xy - uMin) / uSize;
      vec4 mv = modelViewMatrix * vec4(position + normal * 0.0025, 1.0);
      vN = normalize(normalMatrix * normal); vView = -mv.xyz;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uWipe, uHaze;
    varying vec2 vUv; varying vec3 vN; varying vec3 vView;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<5;i++){ v += a*noise(p); p *= 2.03; a *= 0.5; } return v; }
    void main(){
      float n = fbm(vUv * vec2(7.0, 3.5));
      float cloud = fbm(vUv * vec2(2.6, 1.4) + 3.1);                 // big milky blotches
      float grit = fbm(vUv * vec2(40.0, 20.0) + 7.0);
      // crazing: a web of fine cracks in the UV-damaged clear coat
      float craze = 1.0 - smoothstep(0.0, 0.035, abs(noise(vUv * vec2(55.0, 26.0)) - 0.5));
      craze *= smoothstep(0.35, 0.7, fbm(vUv * vec2(9.0, 5.0) + 11.0));
      float edge = uWipe * 1.25 - 0.12 + (n - 0.5) * 0.1;          // ragged polishing line
      float dirty = smoothstep(edge - 0.05, edge, vUv.x);
      float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 2.0);
      // oxidized polycarbonate: chalky, milky haze tinted yellow-brown, darker where it's worst
      vec3 yel = mix(vec3(0.55, 0.33, 0.04), vec3(0.90, 0.64, 0.16), n);
      vec3 milk = vec3(0.84, 0.70, 0.42);
      vec3 col = mix(yel, milk, 0.18 + 0.30 * cloud);
      col *= 0.78 + 0.30 * grit;
      col += craze * vec3(0.20, 0.16, 0.08) + fres * vec3(0.22, 0.17, 0.08);
      float a = uHaze * dirty * clamp(0.80 + 0.16 * cloud + 0.10 * grit + craze * 0.1 + fres * 0.2, 0.0, 0.985);
      float line = exp(-pow((vUv.x - edge) * 26.0, 2.0)) * step(0.002, uWipe) * step(uWipe, 0.998);
      gl_FragColor = vec4(col + line * vec3(2.2, 2.0, 1.7), max(a, line * 0.85));
      #include <colorspace_fragment>
    }`,
};

/* ---------- light beams (the model ships two cone meshes) ---------- */
const beamShader = {
  uniforms: { uL: { value: 0 }, uOff: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec3 vW; varying vec3 vN; varying vec3 vView;
    void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
      vN = normalize(mat3(modelMatrix) * normal); vView = cameraPosition - w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */ `
    uniform float uL, uOff; varying vec3 vW; varying vec3 vN; varying vec3 vView;
    void main(){
      float along = 1.0 - smoothstep(3.7 + uOff, 11.0 + uOff, vW.z);
      float soft = pow(abs(dot(normalize(vN), normalize(vView))), 1.4);
      gl_FragColor = vec4(vec3(1.0, 0.96, 0.88), uL * 0.07 * along * soft);
    }`,
};

/* ---------- boot ---------- */
async function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  const mobile = matchMedia("(max-width: 760px)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x09090a);
  scene.fog = new THREE.Fog(0x09090a, 2.3, 3.2); // hides the car until the reveal (headlight parts opt out)
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);

  const draco = new DRACOLoader().setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.7/");
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(MODEL);
  const car = gltf.scene;
  // everything that belongs to the car moves together in the final drive-in
  const vehicle = new THREE.Group();
  scene.add(vehicle);
  vehicle.add(car);
  fixRig(car);
  car.updateMatrixWorld(true);

  /* --- pull the headlight out of the car --- */
  const hlParts = [];
  let beams = null;
  car.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.name === "Material.007") beams = o;
    else if (HL_MATS.has(o.material.name)) {
      const g = carve(o, HL_BOX);
      if (g) hlParts.push([g, o.material]);
    }
  });

  const hlBox = new THREE.Box3();
  hlParts.forEach(([g]) => { g.computeBoundingBox(); hlBox.union(g.boundingBox); });
  const home = hlBox.getCenter(new THREE.Vector3());
  const hl = new THREE.Group();
  hl.position.copy(home);
  vehicle.add(hl);

  const hlMats = {};
  let lensGeo = null;
  for (const [g, mat] of hlParts) {
    g.translate(-home.x, -home.y, -home.z);
    let m = mat.clone();
    if (mat.name === "window.001") {
      lensGeo = g;
      m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false });
    }
    m.fog = false;
    hlMats[mat.name] = m;
    hl.add(new THREE.Mesh(g, m));
  }

  // oxidation overlay on the lens
  lensGeo.computeBoundingBox();
  const lb = lensGeo.boundingBox;
  const haze = new THREE.ShaderMaterial({ ...hazeShader, uniforms: THREE.UniformsUtils.clone(hazeShader.uniforms), transparent: true, depthWrite: false, side: THREE.DoubleSide });
  haze.uniforms.uMin.value.set(lb.min.x, lb.min.y);
  haze.uniforms.uSize.value.set(lb.max.x - lb.min.x, lb.max.y - lb.min.y);
  const hazeMesh = new THREE.Mesh(lensGeo, haze);
  hazeMesh.renderOrder = 2;
  hl.add(hazeMesh);

  // soft glow behind the floating headlight
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture([[0, "rgba(255,190,90,1)"], [0.35, "rgba(255,140,30,.35)"], [1, "rgba(0,0,0,0)"]]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  glow.scale.set(2.2, 1.4, 1);
  glow.position.set(0, 0, -0.35);
  hl.add(glow);

  // light pool on the road in front of the car
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(5, 7), new THREE.MeshBasicMaterial({ map: radialTexture([[0, "rgba(255,244,225,.9)"], [0.5, "rgba(255,230,190,.25)"], [1, "rgba(0,0,0,0)"]]), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.005, 6.2);
  vehicle.add(pool);

  if (beams) {
    beams.material = new THREE.ShaderMaterial({ ...beamShader, uniforms: THREE.UniformsUtils.clone(beamShader.uniforms), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    beams.renderOrder = 3;
  }

  // the car's headlight/DRL materials (its other headlight) switch on at the end
  const carLights = new Set();
  car.traverse((o) => {
    if (!o.isMesh) return;
    if (LIGHT_MATS.has(o.material.name)) carLights.add(o.material);
    else if (/interior/.test(o.material.name) && o.material.emissiveIntensity) o.material.emissiveIntensity = 0.15; // cabin lights would bloom
  });
  const white = new THREE.Color(1, 0.97, 0.92), amber = new THREE.Color(1, 0.62, 0.2);

  /* --- post --- */
  const composer = new EffectComposer(renderer);
  composer.renderTarget1.samples = composer.renderTarget2.samples = 4;
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.4, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // front bumper (the light-beam cones stick out far ahead of the car, so they don't count)
  const bodyBox = new THREE.Box3();
  car.traverse((o) => { if (o.isMesh && o !== beams) bodyBox.expandByObject(o); });
  const FRONT_Z = bodyBox.max.z;

  /* --- layout --- */
  const float = home.clone().add(new THREE.Vector3(-0.1, 0.2, 3.4));
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // camera keys: [progress, position, target, fit] — fit = how much to pull back on narrow screens
  const keys = [
    [0.0, float.clone().add(V(0.5, 0.12, 1.8)), float.clone().add(V(0, -0.2, 0)), 0.85],
    [0.45, float.clone().add(V(-0.3, 0.05, 1.3)), float.clone().add(V(-0.2, -0.1, 0)), 0.85],
    [0.76, V(3.5, 1.4, 8.3), V(0.25, 0.68, 2.3), 1.6],
    [0.88, V(0, 1.05, 10.2), V(0, 0.68, 2.4), 1.6], // dead-on front view, then the car drives in
    [1.0, V(0, 1.05, 10.2), V(0, 0.68, 2.4), 1.6],
  ];
  let aspect = 1, W = 1, H = 1;
  function resize() {
    const w = (W = stage.clientWidth), h = (H = stage.clientHeight);
    aspect = w / h;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.resolution.set(w, h);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize);
  resize();

  const tmpP = new THREE.Vector3(), tmpT = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();
  const hlSize = hlBox.getSize(new THREE.Vector3());
  const HL_SPAN = Math.max(hlSize.x, hlSize.z) * 1.35; // headlight + a little air (it turns while floating)
  const hlWorld = new THREE.Vector3();
  function placeCamera(p) {
    let i = 0;
    while (i < keys.length - 2 && p > keys[i + 1][0]) i++;
    const [pa, Pa, Ta, Fa] = keys[i], [pb, Pb, Tb, Fb] = keys[i + 1];
    const t = ease(clamp((p - pa) / (pb - pa)));
    tmpT.lerpVectors(Ta, Tb, t);
    tmpP.lerpVectors(Pa, Pb, t);
    let fit = Math.max(1, lerp(Fa, Fb, t) / aspect);
    // Portrait phones, headlight phase: the desktop framing parks the lens on the right (text on the left)
    // and crops it. Center on the headlight and back off until its whole width fits the screen.
    const narrow = aspect < 1 ? 1 - ss(0.46, 0.62, p) : 0;
    if (narrow > 0) {
      hl.getWorldPosition(hlWorld);
      tmpT.x = lerp(tmpT.x, hlWorld.x, narrow);
      tmpT.z = lerp(tmpT.z, hlWorld.z, narrow);
      const dist = tmpP.distanceTo(tmpT);
      const need = HL_SPAN / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect);
      fit = lerp(fit, Math.max(fit, need / dist), narrow);
    }
    camera.position.copy(tmpT).addScaledVector(tmpP.sub(tmpT), Math.min(fit, 4.5));
    camera.lookAt(tmpT);
  }

  /* --- callouts: tags + leader lines pinned to points on the headlight --- */
  // nearest lens vertex to a (u,v) spot on its front face, in the headlight's local space
  const lensPos = lensGeo.attributes.position, lensCache = new Map();
  const lbSize = lb.getSize(new THREE.Vector3());
  function lens(u, v) {
    const key = Math.round(u * 50) + ":" + Math.round(v * 50);
    if (lensCache.has(key)) return lensCache.get(key);
    let best = 0, bd = Infinity;
    for (let i = 0; i < lensPos.count; i++) {
      const du = (lensPos.getX(i) - lb.min.x) / lbSize.x - u, dv = (lensPos.getY(i) - lb.min.y) / lbSize.y - v;
      const d = du * du + dv * dv - lensPos.getZ(i) * 1e-3; // ties → the outermost surface
      if (d < bd) { bd = d; best = i; }
    }
    const pt = new THREE.Vector3().fromBufferAttribute(lensPos, best);
    lensCache.set(key, pt);
    return pt;
  }
  const onLens = (u, v) => hl.localToWorld(lens(clamp(u, 0.04, 0.96), v).clone());
  const otherHome = new THREE.Vector3(-home.x, home.y, home.z); // the car is symmetric about x = 0
  const onCar = (v) => vehicle.localToWorld(v.clone());
  let edge = 0; // where the polishing line currently is (lens u)
  // [show from, to, anchor, label offset in px (desktop)]
  const TAGS = {
    t1: [0.10, 0.27, () => onLens(0.22, 0.72), [-170, -90]],
    t2: [0.12, 0.27, () => onLens(0.78, 0.35), [150, -120]],
    t3: [0.14, 0.27, () => onLens(0.55, 0.5), [170, 80]],
    t4: [0.29, 0.46, () => onLens(edge, 0.55), [0, -150]],
    t5: [0.31, 0.46, () => onLens(edge - 0.25, 0.4), [-170, 70]],
    t6: [0.31, 0.43, () => onLens(edge + 0.25, 0.6), [170, 90]],
    t7: [0.54, 0.74, () => onLens(0.5, 0.5), [160, -100]],
    t8: [0.84, 0.93, () => onCar(home), [110, -130]],
    t9: [0.85, 0.93, () => onCar(otherHome), [-110, -130]],
  };
  // each caption is wired to the spot it talks about
  const CAP_ANCHORS = [() => onLens(0.5, 0.5), () => onLens(edge, 0.55), () => hl.getWorldPosition(new THREE.Vector3()), () => onCar(home)];
  const capEls = [...root.querySelectorAll(".h3-cap")];
  const svg = root.querySelector(".h3-lines");
  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.appendChild(e); return e; };
  const tags = Object.entries(TAGS).map(([id, [a, b, at, off]]) => ({
    a, b, at, off, el: root.querySelector(`[data-tag="${id}"]`),
    line: mk("line", { class: "h3-line", pathLength: 1 }),
    dot: mk("circle", { class: "h3-dot", r: 4 }),
    ring: mk("circle", { class: "h3-ring", r: 11 }),
  }));
  const wires = capEls.map((el, i) => ({ el, at: CAP_ANCHORS[i], line: mk("polyline", { class: "h3-wire", pathLength: 1 }), dot: mk("circle", { class: "h3-dot", r: 3 }) }));
  const fade = (a, b, p) => Math.min(ss(a, a + 0.035, p), 1 - ss(b - 0.035, b, p));
  const scr = new THREE.Vector3();
  function toScreen(v) { scr.copy(v).project(camera); return [(scr.x + 1) / 2 * W, (1 - scr.y) / 2 * H, scr.z < 1]; }
  const show = (els, on) => els.forEach((e) => (e.style.visibility = on ? "visible" : "hidden"));

  function updateCallouts(p, time) {
    vehicle.updateMatrixWorld();
    camera.updateMatrixWorld();
    const k = W < 760 ? 0.5 : 1; // shorter leaders on phones
    const pulse = 1 + Math.sin(time * 4) * 0.25;
    for (const t of tags) {
      const o = fade(t.a, t.b, p);
      const [x, y, inFront] = toScreen(t.at());
      const on = o > 0.01 && inFront;
      show([t.el, t.line, t.dot, t.ring], on);
      if (!on) continue;
      const lw = t.el.offsetWidth, lh = t.el.offsetHeight;
      const lx = clamp(x + t.off[0] * k, lw / 2 + 12, W - lw / 2 - 12), ly = clamp(y + t.off[1] * k, lh / 2 + 80, H - lh / 2 - 12);
      t.el.style.opacity = o.toFixed(3);
      t.el.style.transform = `translate(${(lx - lw / 2).toFixed(1)}px,${(ly - lh / 2).toFixed(1)}px)`;
      t.line.setAttribute("x1", x); t.line.setAttribute("y1", y); t.line.setAttribute("x2", lx); t.line.setAttribute("y2", ly);
      t.line.style.strokeDashoffset = (1 - ss(0, 0.7, o)).toFixed(3);
      t.dot.setAttribute("cx", x); t.dot.setAttribute("cy", y); t.dot.style.opacity = o;
      t.ring.setAttribute("cx", x); t.ring.setAttribute("cy", y); t.ring.setAttribute("r", (11 * pulse).toFixed(1)); t.ring.style.opacity = o * 0.6;
    }
    const box = stage.getBoundingClientRect();
    for (const w of wires) {
      const o = parseFloat(w.el.style.opacity) || 0;
      show([w.line, w.dot], o > 0.01);
      if (o <= 0.01) continue;
      const [x, y] = toScreen(w.at());
      const h2 = w.el.querySelector("h2").getBoundingClientRect();
      // from just above the headline's right end: up, across, then up into the anchor
      const sx = Math.min(h2.right - box.left + 18, W - 16), sy = h2.top - box.top - 8;
      const my = Math.max(y + 40, Math.min(sy - 30, (sy + y) / 2));
      w.line.setAttribute("points", `${sx},${sy} ${sx},${my} ${x},${my} ${x},${y}`);
      w.line.style.strokeDashoffset = (1 - ss(0.2, 1, o)).toFixed(3);
      w.dot.setAttribute("cx", sx); w.dot.setAttribute("cy", sy); w.dot.style.opacity = o;
    }
  }

  /* --- "keep scrolling" cue --- */
  const cue = root.querySelector(".h3-cue");
  let lastScroll = performance.now();

  /* --- scroll --- */
  let target = 0, cur = -1;
  function readScroll() {
    const r = root.getBoundingClientRect();
    target = clamp(-r.top / Math.max(1, r.height - innerHeight));
    lastScroll = performance.now();
  }
  addEventListener("scroll", readScroll, { passive: true });
  readScroll();

  function update(p, time) {
    // 0.08–0.45 restore · 0.45–0.74 fly in + car reveal · 0.76–0.86 lights on · 0.88–1 drives toward us
    const wipe = ss(0.08, 0.44, p);
    const fly = ease(ss(0.46, 0.74, p));
    const reveal = ss(0.5, 0.74, p);
    let L = ss(0.76, 0.86, p);
    if (p > 0.76 && p < 0.81) L *= (Math.sin(p * 900) > -0.2 ? 1 : 0.25); // ignition flicker

    haze.uniforms.uWipe.value = wipe;
    // the lens itself goes from frosted to glass as it's restored
    const lensM = hlMats["window.001"];
    lensM.opacity = lerp(0.55, 0.1, wipe);
    lensM.roughness = lerp(0.75, 0.04, wipe);
    lensM.clearcoat = lerp(0.1, 1, wipe);

    // headlight: idle sway while floating, then dock into its socket
    const idle = (1 - fly) * Math.sin(time * 0.6) * 0.06;
    hl.position.lerpVectors(float, home, fly);
    hl.position.y += (1 - fly) * Math.sin(time * 0.9) * 0.015;
    q0.setFromEuler(new THREE.Euler(0.12, -0.45 + idle + wipe * 0.3, 0.04));
    hl.quaternion.slerpQuaternions(q0, q1, fly);

    glow.material.opacity = (1 - fly) * lerp(0.3, 0.5, wipe);
    glow.material.color.copy(amber).lerp(white, wipe);

    // inner lights: dim amber while oxidized → off-white idle → full on
    for (const [name, m] of Object.entries(hlMats)) {
      if (!LIGHT_MATS.has(name)) continue;
      m.emissive.copy(amber).lerp(white, wipe);
      m.emissiveIntensity = lerp(lerp(0.35, 0.2, wipe), 4.5, L);
    }
    // the car emerges from the dark, then its other headlight switches on too
    const r = Math.pow(reveal, 2.5);
    scene.fog.near = lerp(2.3, 40, r);
    scene.fog.far = lerp(3.2, 80, r);
    for (const m of carLights) { m.emissive.copy(white); m.emissiveIntensity = lerp(0.2, 4.5, L); }
    if (beams) beams.material.uniforms.uL.value = L;
    pool.material.opacity = L * 0.22;
    // only the lamps should bloom once the car is lit: paint reflections stay under the threshold
    bloom.strength = lerp(0.25, 0.8, L);
    bloom.threshold = lerp(1.05, 2.6, reveal);
    bloom.radius = lerp(0.4, 0.12, L);

    placeCamera(p);
    // camera breathes a little so the frame never feels frozen — settles once the car faces us
    camera.position.x += Math.sin(time * 0.25) * 0.03 * (0.4 + L) * (1 - ss(0.86, 0.98, p));

    // final beat: the car rolls toward the viewer until its headlights fill the frame.
    // Stop distance adapts to the screen so the nose never clips on narrow phones.
    const drive = ease(ss(0.88, 1.0, p));
    const stopAt = Math.max(2.9, 3.4 / aspect);           // camera → front bumper at the end
    const dz = Math.max(0, camera.position.z - FRONT_Z - stopAt);
    vehicle.position.z = drive * dz;
    // engine idle + suspension: a faint shimmy while rolling, settling as it stops
    const rolling = Math.sin(Math.PI * ss(0.88, 1.0, p));
    vehicle.position.y = (Math.sin(time * 23) * 0.004 + Math.sin(time * 3.1) * 0.006) * rolling;
    vehicle.rotation.x = -0.012 * rolling;                // nose dips slightly as it brakes
    if (beams) beams.material.uniforms.uOff.value = vehicle.position.z;

    for (const el of caps) {
      const [a, b] = el.dataset.show.split(",").map(Number);
      const o = Math.min(ss(a, a + 0.04, p), 1 - ss(b - 0.04, b, p));
      el.style.opacity = o.toFixed(3);
      el.style.transform = `translateY(${((1 - o) * 18).toFixed(1)}px)`;
      el.style.visibility = o > 0.01 ? "visible" : "hidden";
    }

    edge = clamp(wipe * 1.25 - 0.12);
    updateCallouts(p, time);

    root.style.setProperty("--p", p.toFixed(4));
    const co = 1 - ss(0.8, 0.85, p);
    cue.style.opacity = co.toFixed(3);
    cue.style.visibility = co > 0.01 ? "visible" : "hidden";
    cue.classList.toggle("started", p > 0.03);
    // standing still mid-story? nudge harder
    cue.classList.toggle("nudge", p < 0.8 && performance.now() - lastScroll > 2200);
  }

  /* --- loop (only while the hero is on screen) --- */
  let visible = true, raf = 0;
  const snap = location.search.includes("h3snap"); // screenshots: skip scroll smoothing
  const clock = new THREE.Clock();
  function frame() {
    raf = 0;
    if (!visible) return;
    cur = cur < 0 || snap ? target : cur + (target - cur) * 0.075;
    update(cur, clock.getElapsedTime());
    composer.render();
    raf = requestAnimationFrame(frame);
  }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) raf = requestAnimationFrame(frame);
  }).observe(root);

  frame();
  root.classList.add("ready");
}

boot().catch((err) => {
  console.error("hero3d:", err);
  root.classList.remove("on");
});
