import { parentPort, workerData } from "node:worker_threads";
import { upscaleMinimapPng } from "./minimap-upscale";

// The minimap upscale (#1310) takes about a second per image: it runs here,
// off the main thread, so the window and the IPC never stall.
parentPort?.postMessage(
	upscaleMinimapPng(Buffer.from(workerData as Uint8Array)),
);
