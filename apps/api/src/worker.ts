import { Worker } from "bullmq";
import { connection } from "./lib/redis.ts";
import { db } from "./lib/db.ts";
import { sendTemplate, type TemplateKey } from "./services/messaging.ts";
import { runCampaign } from "./jobs/campaigns.ts";
import { transcode } from "./services/media.ts";

const notify = new Worker<{ bookingId: string; key: TemplateKey }>("notify", async (job) => {
  const b = await db.booking.findUnique({ where: { id: job.data.bookingId }, select: { status: true, customer: { select: { marketingOptIn: true } } } });
  if (!b) return "booking gone";
  // a reminder for a cancelled booking must never go out
  if (b.status === "CANCELLED" && job.data.key !== "booking_cancelled") return "skipped: cancelled";
  const afterJob = ["completed_invoice", "review_request", "recall_12m"];
  if (afterJob.includes(job.data.key) && b.status !== "COMPLETED") return "skipped: not completed (undone)";
  if (job.data.key === "booking_payment_link" && b.status !== "PENDING_PAYMENT") return "skipped: already paid";
  // the one-year follow-up is promotional: only for customers who opted in
  if (job.data.key === "recall_12m" && !b.customer.marketingOptIn) return "skipped: no marketing consent";
  await sendTemplate(job.data.bookingId, job.data.key);
  return "sent";
}, { connection, concurrency: 3 });

// one campaign at a time per worker process keeps the send rate predictable
const campaigns = new Worker<{ campaignId: string }>("campaigns", (job) => runCampaign(job.data.campaignId), { connection, concurrency: 1 });

// one video at a time: ffmpeg already uses every core
const media = new Worker<{ id: string }>("media", (job) => transcode(job.data.id), { connection, concurrency: 1, lockDuration: 10 * 60_000 });

for (const w of [notify, campaigns, media]) {
  w.on("failed", (job, err) => console.error(`[${w.name}] job ${job?.id} failed:`, err.message));
}
console.log("worker ready: notify, campaigns, media");

const shutdown = async () => { await Promise.all([notify.close(), campaigns.close(), media.close()]); await db.$disconnect(); process.exit(0); };
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
