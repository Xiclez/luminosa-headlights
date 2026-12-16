/** Public-site media: before/after photos and work videos, uploaded by the business from the admin panel.
 *  Files live in MEDIA_DIR/<tenantId>/ and Caddy serves that folder at /media. */
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import type { Readable } from "node:stream";
import sharp from "sharp";
import { env } from "../config.ts";
import { db, type MediaItem } from "../lib/db.ts";
import { randomToken } from "../lib/crypto.ts";
import { mediaQueue } from "../lib/redis.ts";

export const PHOTO_MAX_BYTES = 30 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 600 * 1024 * 1024;

const abs = (rel: string) => join(env.MEDIA_DIR, rel);
const newName = (tenantId: string) => `${tenantId}/${Date.now().toString(36)}-${randomToken(6)}`;
const nextSort = async (tenantId: string, kind: string) =>
  ((await db.mediaItem.aggregate({ where: { tenantId, kind }, _max: { sort: true } }))._max.sort ?? 0) + 1;

/** Photos are resized right away: phone pictures are rotated per EXIF and shrunk to a web-friendly WebP + thumbnail. */
export async function savePhoto(tenantId: string, buf: Buffer) {
  const base = newName(tenantId);
  await mkdir(abs(tenantId), { recursive: true });
  const img = sharp(buf, { failOn: "error" }).rotate();
  const full = await img.clone().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toFile(abs(`${base}.webp`));
  await img.clone().resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toFile(abs(`${base}-t.webp`));
  return db.mediaItem.create({
    data: { tenantId, kind: "photo", status: "ready", file: `${base}.webp`, poster: `${base}-t.webp`, width: full.width, height: full.height, sort: await nextSort(tenantId, "photo") },
  });
}

/** Videos are stored as uploaded and transcoded by the worker (iPhone .mov/HEVC doesn't play in every browser). */
export async function saveVideo(tenantId: string, stream: Readable, isTruncated: () => boolean) {
  const base = newName(tenantId);
  await mkdir(abs(tenantId), { recursive: true });
  const src = `${base}.src`;
  await pipeline(stream, createWriteStream(abs(src)));
  if (isTruncated()) { await rm(abs(src), { force: true }); throw Object.assign(new Error("El video pesa más de 600 MB"), { statusCode: 413 }); }
  const item = await db.mediaItem.create({ data: { tenantId, kind: "video", status: "processing", file: src, sort: await nextSort(tenantId, "video") } });
  await mediaQueue.add("transcode", { id: item.id }, { jobId: `transcode-${item.id}`, attempts: 2, removeOnComplete: 200, removeOnFail: 500 });
  return item;
}

function run(cmd: string, args: string[]) {
  return new Promise<string>((res, rej) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", errOut = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (errOut = (errOut + d).slice(-2000)));
    p.on("error", rej);
    p.on("close", (code) => (code === 0 ? res(out) : rej(new Error(`${cmd} exited ${code}: ${errOut.trim().split("\n").pop()}`))));
  });
}

/** Worker job: H.264/AAC MP4 (longest side ≤ 1280, faststart for streaming) + a poster frame. */
export async function transcode(id: string) {
  const item = await db.mediaItem.findUnique({ where: { id } });
  if (!item || item.status !== "processing") return "skipped";
  const base = item.file.replace(/\.src$/, "");
  try {
    await run("ffmpeg", [
      "-y", "-v", "error", "-i", abs(item.file),
      "-vf", "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", abs(`${base}.mp4`),
    ]);
    await run("ffmpeg", ["-y", "-v", "error", "-ss", "0.5", "-i", abs(`${base}.mp4`), "-frames:v", "1", "-vf", "scale='min(720,iw)':-2", "-q:v", "4", abs(`${base}.jpg`)]);
    const [w, h] = (await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", abs(`${base}.mp4`)])).trim().split(",").map(Number);
    await rm(abs(item.file), { force: true });
    await db.mediaItem.update({ where: { id }, data: { status: "ready", file: `${base}.mp4`, poster: `${base}.jpg`, width: w || null, height: h || null, error: null } });
    return "ready";
  } catch (e) {
    await db.mediaItem.update({ where: { id }, data: { status: "failed", error: (e as Error).message.slice(0, 500) } });
    throw e;
  }
}

export async function removeFiles(item: Pick<MediaItem, "file" | "poster">) {
  for (const f of [item.file, item.poster, item.file.replace(/\.src$/, ".mp4")]) if (f) await rm(abs(f), { force: true });
}

export const publicUrl = (rel: string | null) => (rel ? `/media/${rel}` : null);
