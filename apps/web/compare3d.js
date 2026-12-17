/* Before/after slider on the 3D headlight: one scene drawn twice per frame with a scissor split at the
   slider — oxidized on the left of the handle, restored on the right. Falls back to the photo slider. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildHeadlight, fixRig, LIGHT_MATS, MODEL } from "./headlight3d.js?v=7";

const box = document.getElementById("ba");
const canvas = box.querySelector(".ba-canvas");
const range = box.querySelector("input[type=range]");

async function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(2, 3, 4);
  scene.add(key);

  const draco = new DRACOLoader().setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.7/");
  const car = (await new GLTFLoader().setDRACOLoader(draco).loadAsync(MODEL)).scene;
  fixRig(car);
  car.updateMatrixWorld(true);
  const { hl, hlBox, hlMats, setLens } = buildHeadlight(car);
  hl.position.set(0, 0, 0);
  scene.add(hl);
  const lights = Object.entries(hlMats).filter(([n]) => LIGHT_MATS.has(n)).map(([, m]) => m);
  const amber = new THREE.Color(1, 0.62, 0.2), white = new THREE.Color(1, 0.97, 0.92);

  // frame the headlight: same three-quarter angle as the hero, fitted to the box
  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 20);
  const radius = hlBox.getBoundingSphere(new THREE.Sphere()).radius;
  const baseYaw = -0.3;
  function resize() {
    const w = box.clientWidth, h = box.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const fitH = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
    const fitW = fitH / Math.min(1, camera.aspect);
    camera.position.set(0, radius * 0.15, Math.max(fitH, fitW) * 0.72);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    draw();
  }

  const side = (restored) => {
    setLens(restored ? 1 : 0);
    for (const m of lights) { m.emissive.copy(restored ? white : amber); m.emissiveIntensity = restored ? 0.25 : 0.35; }
  };

  let t = 0;
  function draw() {
    // CSS pixels (three.js applies the pixel ratio); the scissor origin is bottom-left
    const w = box.clientWidth, h = box.clientHeight, cut = (range.value / 100) * w;
    hl.rotation.set(0.1, baseYaw + Math.sin(t * 0.5) * 0.12, 0.03);
    renderer.setViewport(0, 0, w, h);
    renderer.setScissorTest(true);
    side(false); renderer.setScissor(0, 0, cut, h); renderer.render(scene, camera);
    side(true); renderer.setScissor(cut, 0, w - cut, h); renderer.render(scene, camera);
    renderer.setScissorTest(false);
  }

  // gentle sway only while visible (and not at all with reduced motion)
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let visible = false, raf = 0, on = true;
  const clock = new THREE.Clock();
  function loop() {
    raf = 0;
    if (!visible || !on) return;
    t = clock.getElapsedTime();
    draw();
    raf = requestAnimationFrame(loop);
  }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && on && !still && !raf) raf = requestAnimationFrame(loop);
  }).observe(box);
  range.addEventListener("input", () => still && on && draw());
  addEventListener("resize", () => on && resize());

  // 2D (photo) / 3D switch; the visitor's choice is remembered
  const mode = box.querySelector(".ba-mode input");
  try { mode.checked = localStorage.getItem("ba-mode") !== "2d"; } catch {}
  const apply = () => {
    on = mode.checked;
    box.classList.toggle("is3d", on);
    try { localStorage.setItem("ba-mode", on ? "3d" : "2d"); } catch {}
    if (!on) return;
    resize();
    if (visible && !still && !raf) raf = requestAnimationFrame(loop);
  };
  mode.addEventListener("change", apply);
  mode.parentElement.hidden = false;
  apply();
}

boot().catch((err) => console.error("compare3d:", err));
