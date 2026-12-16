import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../lib/db.ts";
import { audit, can, HttpError, tenantOf } from "../lib/auth.ts";
import { PHOTO_MAX_BYTES, publicUrl, removeFiles, savePhoto, saveVideo } from "../services/media.ts";

const KIND = z.enum(["photo", "video"]);

export default async function mediaRoutes(app: FastifyInstance) {
  app.get("/media", { preHandler: can("media.manage") }, async (req) => {
    const { kind } = z.object({ kind: KIND }).parse(req.query);
    const items = await db.mediaItem.findMany({ where: { tenantId: tenantOf(req), kind }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
    return items.map((x) => ({ ...x, url: x.status === "ready" ? publicUrl(x.file) : null, poster: publicUrl(x.poster) }));
  });

  /** multipart: one file per request, `kind` sent as a query param so the file can be streamed straight to disk. */
  app.post("/media", { preHandler: can("media.manage") }, async (req) => {
    const { kind } = z.object({ kind: KIND }).parse(req.query);
    const tid = tenantOf(req);
    const part = await req.file();
    if (!part) throw new HttpError(400, "Falta el archivo");
    const type = part.mimetype;
    let item;
    if (kind === "photo") {
      if (!type.startsWith("image/")) throw new HttpError(415, "Sube una imagen (JPG, PNG o WebP)");
      const buf = await part.toBuffer();
      if (buf.length > PHOTO_MAX_BYTES) throw new HttpError(413, "La foto pesa más de 30 MB");
      item = await savePhoto(tid, buf).catch((e) => { req.log.warn(e); throw new HttpError(415, "No se pudo leer la imagen (si es HEIC, expórtala como JPG)"); });
    } else {
      if (!type.startsWith("video/")) throw new HttpError(415, "Sube un video (MP4 o MOV)");
      item = await saveVideo(tid, part.file, () => part.file.truncated);
    }
    await audit(req, "media.upload", item.id, { kind });
    return item;
  });

  app.patch("/media/:id", { preHandler: can("media.manage") }, async (req) => {
    const b = z.object({
      captionEn: z.string().max(120), captionEs: z.string().max(120), place: z.string().max(60), active: z.boolean(),
    }).partial().parse(req.body);
    const r = await db.mediaItem.updateMany({ where: { id: (req.params as { id: string }).id, tenantId: tenantOf(req) }, data: b });
    if (!r.count) throw new HttpError(404, "Not found");
    return { ok: true };
  });

  /** New order for one kind: the full list of ids, first = shown first on the site. */
  app.post("/media/reorder", { preHandler: can("media.manage") }, async (req) => {
    const { ids } = z.object({ ids: z.array(z.string()).max(500) }).parse(req.body);
    const tid = tenantOf(req);
    await db.$transaction(ids.map((id, i) => db.mediaItem.updateMany({ where: { id, tenantId: tid }, data: { sort: i + 1 } })));
    return { ok: true };
  });

  app.delete("/media/:id", { preHandler: can("media.manage") }, async (req) => {
    const item = await db.mediaItem.findFirst({ where: { id: (req.params as { id: string }).id, tenantId: tenantOf(req) } });
    if (!item) throw new HttpError(404, "Not found");
    await db.mediaItem.delete({ where: { id: item.id } });
    await removeFiles(item);
    await audit(req, "media.delete", item.id);
    return { ok: true };
  });
}
