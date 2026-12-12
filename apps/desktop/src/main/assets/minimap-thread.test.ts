import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { minimapWorkerTimeout, upscaleWith } from "./minimap-thread";

// electron-vite turns this import into a path; Vitest would run the module.
vi.mock("./minimap-worker?modulePath", () => ({ default: "worker.js" }));

/** A worker that never answers, as a hung or looping upscale would. */
class StuckWorker extends EventEmitter {
	terminate = vi.fn(async () => 1);
}

describe("minimap upscale worker (#1310)", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("stops a worker that does not finish in time, and fails so the download is kept", async () => {
		vi.useFakeTimers();
		const worker = new StuckWorker();
		const result = upscaleWith(() => worker)(Buffer.from("png"));
		const settled = vi.fn();
		result.then(settled, settled);
		await vi.advanceTimersByTimeAsync(minimapWorkerTimeout - 1);
		expect(settled).not.toHaveBeenCalled();
		expect(worker.terminate).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		await expect(result).rejects.toThrow(/timed out/);
		expect(worker.terminate).toHaveBeenCalledOnce();
	});

	it("answers with the worker's image and clears its timer", async () => {
		vi.useFakeTimers();
		const worker = new StuckWorker();
		const result = upscaleWith(() => worker)(Buffer.from("png"));
		worker.emit("message", new Uint8Array([1, 2, 3]));
		await expect(result).resolves.toEqual(Buffer.from([1, 2, 3]));
		expect(vi.getTimerCount()).toBe(0);
		expect(worker.terminate).not.toHaveBeenCalled();
	});
});
