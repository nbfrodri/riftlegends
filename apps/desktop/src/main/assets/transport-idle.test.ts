import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { png, response } from "./cache-test-kit";
import { NetworkUnavailable, withResponse } from "./transport";

const url = new URL("https://raw.communitydragon.org/16.23/file.png");

/** Fails like a real request once its signal aborts. */
const aborted = (signal: AbortSignal) =>
	new Promise<never>((_resolve, reject) =>
		signal.addEventListener("abort", () => reject(signal.reason), {
			once: true,
		}),
	);

const readAll = async ({ body }: { body: AsyncIterable<Uint8Array> }) => {
	let size = 0;
	for await (const chunk of body) size += chunk.length;
	return size;
};

describe("download deadline without bytes (#1363)", () => {
	beforeEach(() => {
		// One timer on the fake clock, so no test waits for real.
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it("a slow download that keeps receiving bytes is not cancelled", async () => {
		const size = await withResponse(
			async (_url, _headers, signal) => ({
				...response(png),
				body: (async function* () {
					for (let chunk = 0; chunk < 4; chunk++) {
						await vi.advanceTimersByTimeAsync(10_000);
						signal.throwIfAborted();
						yield png;
					}
				})(),
			}),
			url,
			{},
			readAll,
		);
		expect(size).toBe(png.length * 4);
	});

	it("a download that stops receiving bytes is cancelled 15 s after the last one", async () => {
		const done = withResponse(
			async (_url, _headers, signal) => ({
				...response(png),
				body: (async function* () {
					yield png;
					await aborted(signal);
				})(),
			}),
			url,
			{},
			readAll,
		);
		let settled = false;
		done
			.catch(() => undefined)
			.finally(() => {
				settled = true;
			});
		await vi.advanceTimersByTimeAsync(14_999);
		expect(settled).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		await expect(done).rejects.toBeInstanceOf(NetworkUnavailable);
	});

	it("each chunk renews the one deadline timer, which is cleared at the end", async () => {
		const timers: number[] = [];
		await withResponse(
			async () => ({
				...response(png),
				body: (async function* () {
					for (let chunk = 0; chunk < 4; chunk++) {
						await vi.advanceTimersByTimeAsync(1_000);
						yield png;
					}
				})(),
			}),
			url,
			{},
			async ({ body }) => {
				for await (const _chunk of body) timers.push(vi.getTimerCount());
			},
		);
		expect(timers).toEqual([1, 1, 1, 1]);
		expect(vi.getTimerCount()).toBe(0);
	});
});
