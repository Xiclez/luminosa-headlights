import { Redis } from "ioredis";
import { Queue } from "bullmq";
import { env } from "../config.ts";

export const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
export const connection = { url: env.REDIS_URL };

/** notify: send one templated WhatsApp message (confirmation, reminder, invoice...) */
export const notifyQueue = new Queue("notify", { connection });
/** campaigns: fan-out of promotional broadcasts, throttled in the worker */
export const campaignQueue = new Queue("campaigns", { connection });
/** media: transcode uploaded videos for the public site */
export const mediaQueue = new Queue("media", { connection });

/** Real-time events for the admin panel (SSE). One channel per tenant. */
export const publish = (tenantId: string, type: string, data: unknown) =>
  redis.publish(`events:${tenantId}`, JSON.stringify({ type, data }));
