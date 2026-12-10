import { parentPort, workerData } from "node:worker_threads";
import { upscaleMinimap } from "./minimap-upscale";
import { decodePng, encodePng } from "./png";

// The minimap upscale (#1310) takes about a second per image: it runs here,
// off the main thread, so the window and the IPC never stall.
const png = Buffer.from(workerData as Uint8Array);
parentPort?.postMessage(encodePng(upscaleMinimap(decodePng(png))));
