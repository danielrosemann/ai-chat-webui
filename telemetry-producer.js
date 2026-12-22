import { createTelemetry } from "./telemetry.js";
// Server-side producer: opt-in via env, default off. Buckets only, never prompts.
const t = createTelemetry({ app: "ai-chat-webui", version: "dev",
  endpoint: process.env.TELEMETRY_ENDPOINT || "",
  optIn: process.env.TELEMETRY_OPT_IN === "1" });
export function sizeBucket(chars) { return chars < 500 ? "s" : chars < 2000 ? "m" : chars < 8000 ? "l" : "xl"; }
export function latencyBucket(ms) { return ms < 1000 ? "lt1s" : ms < 5000 ? "1-5s" : ms < 20000 ? "5-20s" : "gt20s"; }
export function chatCompleted(model, size, latency) {
  try { if (t.modelUsed(model, size, latency)) t.flush().catch(() => {}); } catch {}
}
