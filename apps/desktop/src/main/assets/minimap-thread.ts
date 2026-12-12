import { Worker } from "node:worker_threads";
import type { MinimapUpscale } from "./minimap-cache";
import workerPath from "./minimap-worker?modulePath";

/**
 * 1.5 to 3 s per minimap on the development laptop (decode, upscale and
 * encode, #1310): 20 times that, so a slow PC finishes and a stuck worker
 * does not hold the download for ever.
 */
export const minimapWorkerTimeout = 30_000;

/** What the upscale needs of a worker; tests pass one that never answers. */
export interface MinimapWorker {
	once(event: "message", listener: (out: Uint8Array) => void): unknown;
	once(event: "error", listener: (error: Error) => void): unknown;
	once(event: "exit", listener: (code: number) => void): unknown;
	terminate(): Promise<number>;
}

/** Runs each upscale in its own worker, stopped if it takes too long. */
export const upscaleWith =
	(start: (png: Buffer) => MinimapWorker): MinimapUpscale =>
	(png) =>
		new Promise((resolve, reject) => {
			const worker = start(png);
			const timer = setTimeout(() => {
				void worker.terminate().catch(() => {});
				reject(new Error("Minimap upscale timed out"));
			}, minimapWorkerTimeout);
			const settle = () => clearTimeout(timer);
			worker.once("message", (out) => {
				settle();
				resolve(Buffer.from(out));
			});
			worker.once("error", (error) => {
				settle();
				reject(error);
			});
			worker.once("exit", (code) => {
				settle();
				// After a message this does nothing; without one it ends the wait.
				reject(
					new Error(`Minimap worker exited with ${code} before answering`),
				);
			});
		});

/**
 * The minimap upscale in a worker thread, one per image. The heap limit
 * bounds the JavaScript heap only: the image's typed arrays live outside it,
 * so their size is bounded by the 512 px check before decoding.
 */
export const upscaleInWorker = upscaleWith(
	(png) =>
		new Worker(workerPath, {
			workerData: png,
			resourceLimits: { maxOldGenerationSizeMb: 512 },
		}),
);
