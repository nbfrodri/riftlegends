import { Worker } from "node:worker_threads";
import type { MinimapUpscale } from "./minimap-cache";
import workerPath from "./minimap-worker?modulePath";

/** The minimap upscale in a worker thread, one per image (#1310). */
export const upscaleInWorker: MinimapUpscale = (png) =>
	new Promise((resolve, reject) => {
		const worker = new Worker(workerPath, { workerData: png });
		worker.once("message", (out: Uint8Array) => resolve(Buffer.from(out)));
		worker.once("error", reject);
		worker.once("exit", (code) => {
			if (code !== 0) reject(new Error(`Minimap worker exited with ${code}`));
		});
	});
