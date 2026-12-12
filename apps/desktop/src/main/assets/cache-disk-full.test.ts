import { writeFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { createAssetCache } from "./cache";
import { networkError, useCacheFixture } from "./cache-test-kit";

const disk = vi.hoisted(() => ({ code: "", flags: ["w", "wx"] }));
vi.mock("node:fs/promises", async (original) => {
	const fs = await original<typeof import("node:fs/promises")>();
	return {
		...fs,
		// Every new file of the download fails like the disk would.
		open: async (...args: Parameters<typeof fs.open>) => {
			const [path, flags] = args;
			if (disk.code && typeof flags === "string" && disk.flags.includes(flags))
				throw Object.assign(networkError(disk.code), {
					syscall: "open",
					path: String(path),
				});
			return fs.open(...args);
		},
	};
});

describe("a disk that refuses the download (#1364)", () => {
	const t = useCacheFixture();
	it.each([
		["ENOSPC", "disk-full"],
		["EDQUOT", "disk-full"],
		["EACCES", "read-only"],
		["EPERM", "read-only"],
		["EROFS", "read-only"],
	] as const)(
		"%s while downloading the catalog reports %s, not a connection problem",
		async (code, reason) => {
			disk.code = code;
			try {
				const status = await createAssetCache(t.profile, {
					transport: t.transport,
					sounds: [],
				}).sync(true);
				expect(status).toMatchObject({ state: "error", disk: reason });
			} finally {
				disk.code = "";
			}
		},
	);

	it("a failure that is not the disk's reports no disk reason", async () => {
		t.override = async () => ({
			status: 500,
			headers: {},
			body: (async function* () {})(),
		});
		const status = await t.create().sync(true);
		expect(status.state).toBe("error");
		expect(status).not.toHaveProperty("disk");
	});

	it("a full disk while repairing a damaged tile reports disk-full and keeps it listed", async () => {
		const create = () =>
			createAssetCache(t.profile, { transport: t.transport, sounds: [] });
		await create().sync();
		await writeFile(t.source(t.version, "tiles/Ahri.jpg"), "damaged");
		// Only the downloaded file fails: the manifest could still be written.
		Object.assign(disk, { code: "ENOSPC", flags: ["w"] });
		try {
			expect(await create().sync()).toMatchObject({
				state: "error",
				disk: "disk-full",
			});
		} finally {
			Object.assign(disk, { code: "", flags: ["w", "wx"] });
		}
		t.override = async () => {
			throw networkError("ENETUNREACH");
		};
		expect(await create().sync(true)).toEqual({
			state: "ready",
			version: t.version,
			incomplete: true,
		});
	});

	it("a clear that the disk refuses reports no download problem", async () => {
		const cache = t.create();
		await cache.sync();
		disk.code = "EACCES";
		try {
			const status = await cache.clear();
			expect(status.state).toBe("error");
			expect(status).not.toHaveProperty("disk");
		} finally {
			disk.code = "";
		}
	});
});
