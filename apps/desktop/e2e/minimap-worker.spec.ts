import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { encodePng } from "../src/main/assets/png";
import { expect, test } from "./fixtures";

// #1310: the minimap upscale runs in a worker thread built by electron-vite.
// The unit tests run it in-process; this runs the built worker in the app's
// own Node, as `upscaleInWorker` does, so the bundle and fast-png load there.
const chunks = join(__dirname, "../out/main/chunks");
const workerFile = readdirSync(chunks).find((name) =>
	/^minimap-worker-.*\.js$/.test(name),
);

function disc(size: number) {
	const data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++)
			if (Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) < size / 3)
				data.set([180, 140, 90, 255], (y * size + x) * 4);
	return encodePng({ width: size, height: size, data });
}

test("#1310: the built minimap worker enlarges a minimap and refuses a larger image", async ({
	electronApp,
}) => {
	expect(workerFile).toBeDefined();
	// The path main starts the worker from is this chunk.
	expect(readFileSync(join(chunks, "../index.js"), "utf8")).toContain(
		workerFile,
	);
	const run = (png: Buffer) =>
		electronApp.evaluate(
			async (_electron, { path, bytes }) => {
				const { Worker } = process.getBuiltinModule("node:worker_threads");
				const worker = new Worker(path, {
					workerData: Uint8Array.from(bytes),
					resourceLimits: { maxOldGenerationSizeMb: 512 },
				});
				return new Promise<{ out?: number[]; error?: string }>((resolve) => {
					worker.once("message", (out: Uint8Array) =>
						resolve({ out: [...out.subarray(0, 24)] }),
					);
					worker.once("error", (error: Error) =>
						resolve({ error: error.message }),
					);
				});
			},
			{ path: join(chunks, workerFile ?? ""), bytes: [...png] },
		);
	const enlarged = await run(disc(32));
	expect(enlarged.error).toBeUndefined();
	const header = Buffer.from(enlarged.out ?? []);
	expect([header.readUInt32BE(16), header.readUInt32BE(20)]).toEqual([64, 64]);
	expect((await run(disc(600))).error).toMatch(/PNG size: 600×600/);
});
