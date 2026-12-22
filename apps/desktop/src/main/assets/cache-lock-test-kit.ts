import { rm } from "node:fs/promises";
import { expect, vi } from "vitest";

const retry = vi.hoisted(() => vi.fn());
vi.mock("node:timers/promises", async (importOriginal) => {
	const timers = await importOriginal<typeof import("node:timers/promises")>();
	return { ...timers, setTimeout: retry.mockImplementation(timers.setTimeout) };
});

/** Hold the first lock retry until the live owner's files have been checked. */
export async function behindOwner<T>(
	owner: string,
	start: () => Promise<T>,
	check: () => void | Promise<void>,
) {
	let blocked!: () => void;
	const reached = new Promise<void>((resolve) => {
		blocked = resolve;
	});
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	retry.mockImplementationOnce(() => {
		blocked();
		return gate;
	});
	const pending = start();
	try {
		expect(
			await Promise.race([
				reached.then(() => "retry"),
				pending.then(() => "finished"),
			]),
		).toBe("retry");
		await check();
	} finally {
		await rm(owner, { recursive: true, force: true });
		release();
		await pending;
	}
	return pending;
}
