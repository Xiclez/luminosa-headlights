/* The driver-side headlight of the Mustang model, carved out as its own object with an oxidation
   (yellow haze) overlay on the lens. Shared by the scroll hero and the before/after slider.
   Model: "Ford Mustang Gt 500 With pro Rig FOR FREE!" by NoOb StUfFs — CC BY 4.0 (credited in footer). */
import * as THREE from "three";

export const MODEL = "assets/3d/mustang.glb";

// Driver-side headlight: which materials make it up, and the box (world space) that contains it.
export const HL_MATS = new Set(["Material.003", "window.001", "right_front_light", "foglight_l", "indicator_lr"]);
export const HL_BOX = new THREE.Box3(new THREE.Vector3(0.3, 0.6, 3.2), new THREE.Vector3(1.2, 1.1, 4.3));
export const LIGHT_MATS = new Set(["right_front_light", "foglight_l"]);

/* The Sketchfab export leaves the hood and left door in Blender's Z-up space while the rest of
   the rig is already in world space. Bake every skinned part into a plain mesh in world space. */
export function fixRig(scene) {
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
export const hazeShader = {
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
      // saturated enough to read as yellow after tone mapping + bloom (a paler tint looked cream/white)
      vec3 yel = mix(vec3(0.60, 0.32, 0.01), vec3(0.95, 0.60, 0.05), n);
      vec3 milk = vec3(0.86, 0.66, 0.28);
      vec3 col = mix(yel, milk, 0.08 + 0.18 * cloud);
      col *= 0.78 + 0.30 * grit;
      col += craze * vec3(0.20, 0.16, 0.08) + fres * vec3(0.22, 0.17, 0.08);
      float a = uHaze * dirty * clamp(0.80 + 0.16 * cloud + 0.10 * grit + craze * 0.1 + fres * 0.2, 0.0, 0.985);
      float line = exp(-pow((vUv.x - edge) * 26.0, 2.0)) * step(0.002, uWipe) * step(uWipe, 0.998);
      gl_FragColor = vec4(col + line * vec3(2.2, 2.0, 1.7), max(a, line * 0.85));
      #include <colorspace_fragment>
    }`,
};

/* ---------- headlight object ---------- */
/** Carves the headlight out of `car` (call after fixRig + updateMatrixWorld). The returned group is centered
 *  on the headlight; `home` is where it sits on the car. Lens look is driven by `setLens(wipe)`. */
export function buildHeadlight(car) {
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

  const setLens = (wipe) => {
    haze.uniforms.uWipe.value = wipe;
    // the lens itself goes from frosted to glass as it's restored
    const lensM = hlMats["window.001"];
    lensM.opacity = 0.55 + (0.1 - 0.55) * wipe;
    lensM.roughness = 0.75 + (0.04 - 0.75) * wipe;
    lensM.clearcoat = 0.1 + (1 - 0.1) * wipe;
  };
  return { hl, home, hlBox, hlMats, haze, lensGeo, lb, beams, setLens };
}
