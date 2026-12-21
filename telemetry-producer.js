import { createTelemetry } from "./telemetry.js";
const t = createTelemetry({app:"ai-chat-webui",version:"dev",endpoint:globalThis.TELEMETRY_ENDPOINT||"",optIn:globalThis.TELEMETRY_OPT_IN===true});
export function chatCompleted(model,sizeBucket,latencyBucket){try{if(t.modelUsed(model,sizeBucket,latencyBucket))t.flush().catch(()=>{});}catch{}}
