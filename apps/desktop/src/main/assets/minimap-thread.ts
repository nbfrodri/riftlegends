import { Worker } from "node:worker_threads";
import type { MinimapUpscale } from "./minimap-cache";
import workerPath from "./minimap-worker?modulePath";

/** The minimap upscale in a worker thread, one per image (#1310). */
export const upscaleInWorker: MinimapUpscale = (png) =>
	new Promise((resolve, reject) => {
		// About 100 MB of planes for a 512×512 minimap: a bounded heap stops a
		// bad image before it takes the machine's memory.
		const worker = new Worker(workerPath, {
			workerData: png,
			resourceLimits: { maxOldGenerationSizeMb: 512 },
		});
		worker.once("message", (out: Uint8Array) => resolve(Buffer.from(out)));
		worker.once("error", reject);
		worker.once("exit", (code) => {
			if (code !== 0) reject(new Error(`Minimap worker exited with ${code}`));
		});
	});
