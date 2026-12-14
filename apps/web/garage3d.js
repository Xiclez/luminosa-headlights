/* Pricing "select your ride": the chosen vehicle on a lit turntable, swapped game-style.
   Models (credited in footer): Toyota Corolla 2020 by ItsDiyor (CC BY 4.0), 2023 Toyota RAV4 Hybrid
   by Ddiaz Design (CC BY-NC-SA 4.0), Ford F150 Raptor by Outlaw Games (CC BY-NC 4.0). */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const root = document.getElementById("garage");
const stage = root.querySelector(".gr-stage");
const canvas = root.querySelector(".gr-canvas");

// length = bumper-to-bumper in scene units; yaw fixes models whose nose doesn't point +z
const MODELS = {
  car: { url: "assets/3d/car.glb", length: 4.5, yaw: 0 },
  suv: { url: "assets/3d/suv.glb", length: 4.6, yaw: 0 },
  truck: { url: "assets/3d/truck.glb", length: 5.3, yaw: Math.PI }, // model ships facing backwards
};
const ORDER = ["car", "suv", "truck"];

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;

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

/* Sit the model on the floor, centred, nose along +z, scaled to a real-world length. */
function normalize(obj, { length, yaw }) {
  const wrap = new THREE.Group();
  wrap.add(obj);
  let box = new THREE.Box3().setFromObject(obj);
  let size = box.getSize(new THREE.Vector3());
  if (size.x > size.z) obj.rotation.y = Math.PI / 2; // longest axis → z
  obj.rotation.y += yaw;
  obj.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(obj);
  size = box.getSize(new THREE.Vector3());
  const s = length / size.z;
  obj.scale.setScalar(s);
  obj.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.set(-c.x, -box.min.y, -c.z);
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.frustumCulled = true;
  });
  return wrap;
}

async function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia("(max-width: 760px)").matches ? 1.5 : 2));

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;

  const key = new THREE.SpotLight(0xffe2b8, 60, 20, 0.55, 0.6, 1.6);
  key.position.set(0, 7, 2);
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xffa040, 1.2);
  rim.position.set(-4, 2, -5);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 80);

  /* turntable: dark disc, glowing amber ring, soft contact shadow */
  const table = new THREE.Group();
  scene.add(table);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.7, 0.12, 96), new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.35, metalness: 0.6 }));
  disc.position.y = -0.06;
  table.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.62, 0.018, 8, 160), new THREE.MeshBasicMaterial({ color: 0xffa52b }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.005;
  table.add(ring);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 9.5), new THREE.MeshBasicMaterial({ map: radialTexture([[0.66, "rgba(255,150,30,0)"], [0.75, "rgba(255,150,30,.28)"], [0.84, "rgba(255,150,30,0)"]]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.002;
  scene.add(halo);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTexture([[0, "rgba(0,0,0,.85)"], [0.6, "rgba(0,0,0,.45)"], [1, "rgba(0,0,0,0)"]]), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  scene.add(shadow);

  const loader = new GLTFLoader()
    .setDRACOLoader(new DRACOLoader().setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.7/"))
    .setMeshoptDecoder(MeshoptDecoder);
  const cache = {};
  const progress = {};
  const load = (v) => (cache[v] ||= loader.loadAsync(MODELS[v].url, (e) => {
    if (!e.total) return;
    progress[v] = e.loaded / e.total;
    if (v === want) root.style.setProperty("--load", progress[v].toFixed(3));
  }).then((g) => normalize(g.scene, MODELS[v])));
  // the other two come down once the first is on screen and the browser is idle,
  // or sooner if the visitor reaches for an arrow / tab
  const later = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  const preload = (v) => load(v).catch(() => {});
  root.querySelectorAll(".gr-tabs button").forEach((b) => b.addEventListener("pointerenter", () => preload(b.dataset.veh), { once: true }));
  root.querySelectorAll(".gr-arrow").forEach((b) => b.addEventListener("pointerenter", () => ORDER.forEach(preload), { once: true }));

  /* --- swap animation: current car drives out, next one rolls in --- */
  let shown = null, shownVeh = null, incoming = null, swapT = 1, dir = 1, want = root.dataset.veh, token = 0;
  async function show(v) {
    want = v;
    const my = ++token;
    root.style.setProperty("--load", progress[v] || 0);
    root.classList.add("loading");
    let obj;
    try { obj = await load(v); } catch (e) { console.error("garage3d:", v, e); root.classList.remove("loading"); return; }
    if (my !== token) return;
    root.classList.remove("loading");
    root.classList.add("live");
    if (obj === shown && swapT >= 1) return;
    dir = shownVeh && ORDER.indexOf(v) < ORDER.indexOf(shownVeh) ? -1 : 1;
    if (incoming && incoming !== obj && incoming !== shown) scene.remove(incoming);
    incoming = obj;
    obj.visible = false;
    scene.add(obj);
    swapT = shown ? 0 : 0.5; // first one skips the exit half
    const len = MODELS[v].length;
    shadow.scale.set(len * 0.48, len * 1.05, 1);
    later(() => ORDER.forEach(preload), { timeout: 3000 });
    shownVeh = v;
  }
  root.addEventListener("garage:select", (e) => show(e.detail));
  show(want);

  /* --- drag to spin, otherwise a slow showroom rotation --- */
  const FRONT = -0.6; // three-quarter front view
  let spin = FRONT, vel = 0, drag = null;
  // the closest angle to `spin` that shows the nose (so a vehicle never enters backwards)
  const facing = () => FRONT + Math.round((spin - FRONT) / (Math.PI * 2)) * Math.PI * 2;
  const auto = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.18;
  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    drag = { x: e.clientX, id: e.pointerId };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    drag.x = e.clientX;
    spin += dx * 0.008;
    vel = dx * 0.008 * 60;
  });
  const end = () => (drag = null);
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", end);

  /* --- layout --- */
  let aspect = 1;
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    aspect = w / h;
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    // keep the whole turntable in frame on tall/narrow screens
    const dist = 11.5 * Math.max(1, 1.45 / aspect);
    camera.position.set(0, dist * 0.3, dist);
    camera.lookAt(0, 0.55, 0);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  /* --- loop (only while on screen) --- */
  const clock = new THREE.Clock();
  let visible = false, raf = 0;
  function frame() {
    raf = 0;
    if (!visible) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!drag) {
      vel *= Math.pow(0.04, dt);
      spin += (auto + vel) * dt;
    }
    table.rotation.y = spin;
    shadow.rotation.z = spin;

    if (swapT < 1) {
      swapT = Math.min(1, swapT + dt * 1.6);
      if (swapT < 0.5) {
        const t = easeIn(swapT / 0.5); // exit
        if (shown) { shown.position.x = -dir * t * 9; shown.visible = true; }
        if (incoming) incoming.visible = false;
      } else {
        if (shown && shown !== incoming) { scene.remove(shown); shown.position.x = 0; }
        if (shown !== incoming) { spin = facing(); vel = 0; } // new vehicle rolls in nose-first
        shown = incoming;
        const t = easeOut((swapT - 0.5) / 0.5); // enter
        shown.visible = true;
        shown.position.x = dir * (1 - t) * 9;
        shown.position.y = Math.sin(t * Math.PI) * 0.12;
        shadow.material.opacity = t;
      }
    }
    // cars spin in place; the swap slides them in screen space
    for (const o of [shown, incoming]) if (o) o.rotation.y = spin;
    if (shown) shadow.position.x = shown.position.x;
    ring.material.color.setHSL(0.09, 1, 0.55 + Math.sin(clock.elapsedTime * 2) * 0.06);

    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) { clock.getDelta(); raf = requestAnimationFrame(frame); }
  }).observe(stage);
}

boot().catch((err) => {
  console.error("garage3d:", err);
  root.classList.remove("live", "loading");
});
