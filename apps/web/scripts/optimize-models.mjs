/* Builds the web-ready pricing models: ../models/<source>/scene.gltf → assets/3d/<veh>.glb
   Run: node scripts/optimize-models.mjs   (needs the zips in ../models extracted first) */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, KHRMaterialsClearcoat } from "@gltf-transform/extensions";
import { dedup, prune, textureCompress, meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import sharp from "sharp";
import { statSync } from "node:fs";

const SOURCES = {
  car: "../models/toyota_corolla_2020/scene.gltf",
  suv: "../models/2023_toyota_rav4_hybrid/scene.gltf",
  truck: "../models/ford_f150_raptor/scene.gltf",
};
// cabin + underbody parts the turntable camera never sees (anchored: "Paint_Color" must not match "int_")
const HIDDEN = /carpet|leather|stitch|console|pedal|^int_|seat|topdash|interior|undercarriage|engine/i;
// body-paint materials per model — repainted the same gloss white so the three read as a set
const PAINT = {
  car: /^Paint_Color$/,
  suv: /^(Color_2|Tdummy_material_0_085)$/,
  truck: /__PAINT_1_/,
};

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

const mb = (f) => (statSync(f).size / 1048576).toFixed(1) + " MB";

for (const [veh, src] of Object.entries(SOURCES)) {
  const doc = await io.read(src);
  let dropped = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (HIDDEN.test(prim.getMaterial()?.getName() || "")) { prim.dispose(); dropped++; }
    }
  }
  const clearcoat = doc.createExtension(KHRMaterialsClearcoat);
  let painted = 0;
  for (const mat of doc.getRoot().listMaterials()) {
    if (!PAINT[veh].test(mat.getName())) continue;
    mat.setBaseColorFactor([0.92, 0.92, 0.9, 1]).setMetallicFactor(0.05).setRoughnessFactor(0.32).setBaseColorTexture(null);
    mat.setExtension("KHR_materials_clearcoat", clearcoat.createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(0.06));
    painted++;
  }
  // geometry is left untouched (no weld/simplify) — meshopt + quantization below is visually lossless
  await doc.transform(
    dedup(),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [2048, 2048], quality: 88 }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  const out = `assets/3d/${veh}.glb`;
  await io.write(out, doc);
  console.log(`${veh}: dropped ${dropped} hidden primitives, painted ${painted} materials → ${out} (${mb(out)})`);
}
