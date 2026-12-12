import { readdir, readFile, writeFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { networkError, useCacheFixture } from "./cache-test-kit";
import { serveAsset } from "./protocol";

const cut = vi.hoisted(() => ({
	target: "",
	step: 0,
	after: 0,
	busy: "",
	rms: 0,
}));
vi.mock("node:fs/promises", async (original) => {
	const fs = await original<typeof import("node:fs/promises")>();
	function step(path: unknown) {
		if (
			cut.target &&
			(path === cut.target || path === `${cut.target}.previous`) &&
			++cut.step === cut.after
		)
			throw new Error("Power cut");
	}
	return {
		...fs,
		rm: async (...args: Parameters<typeof fs.rm>) => {
			// The second delete of `busy`, the old copy once the new one is in
			// place, fails like a file another program holds on Windows.
			if (args[0] === cut.busy && ++cut.rms === 2) throw networkError("EBUSY");
			await fs.rm(...args);
			step(args[0]);
		},
		rename: async (...args: Parameters<typeof fs.rename>) => {
			await fs.rename(...args);
			step(args[1]);
		},
	};
});

describe("replacing the active catalog", () => {
	const t = useCacheFixture();
	it.each([1, 2, 3, 4])(
		"opens offline after replacement step %i",
		async (after) => {
			await t.create().sync();
			const path = t.source(t.version, "manifest.json");
			const manifest = JSON.parse(await readFile(path, "utf8"));
			delete manifest.tiles;
			await writeFile(path, JSON.stringify(manifest));
			Object.assign(cut, { target: t.source(t.version), step: 0, after });
			try {
				await t.create().sync();
			} finally {
				cut.target = "";
			}
			t.override = async () => {
				throw networkError("ENETUNREACH");
			};
			const cache = t.create();
			expect(await cache.sync(true)).toMatchObject({
				state: "ready",
				version: t.version,
			});
			expect(cache.getChampions()?.[0]?.key).toBe(103);
			expect(
				(
					await serveAsset(t.profile, {
						method: "GET",
						url: "rift-asset://cdragon/champions/Ahri.png",
					})
				).status,
			).toBe(200);
			expect(cut.step).toBe(after);
		},
	);

	it("the next update removes the folder a cut replacement left behind", async () => {
		await t.create().sync();
		const path = t.source(t.version, "manifest.json");
		const manifest = JSON.parse(await readFile(path, "utf8"));
		delete manifest.tiles;
		await writeFile(path, JSON.stringify(manifest));
		// Cut once the new folder is in place, before the old one is deleted.
		Object.assign(cut, { target: t.source(t.version), step: 0, after: 3 });
		try {
			await t.create().sync();
		} finally {
			cut.target = "";
		}
		expect(await readdir(t.source())).toContain(`${t.version}.previous`);
		t.versionsList = ["16.24.1", "16.23.1"];
		expect(await t.create().sync()).toEqual({
			state: "ready",
			version: "16.24",
		});
		expect((await readdir(t.source())).sort()).toEqual([
			"16.24",
			"current.json",
		]);
	});

	it("an old copy that cannot be deleted yet still ends the replacement ready", async () => {
		await t.create().sync();
		const path = t.source(t.version, "manifest.json");
		const manifest = JSON.parse(await readFile(path, "utf8"));
		delete manifest.tiles;
		await writeFile(path, JSON.stringify(manifest));
		Object.assign(cut, { busy: t.source(`${t.version}.previous`), rms: 0 });
		try {
			expect(await t.create().sync()).toEqual({
				state: "ready",
				version: t.version,
			});
		} finally {
			cut.busy = "";
		}
		// The third delete is pruneVersions, which removes the leftover.
		expect(cut.rms).toBe(3);
		expect(await readdir(t.source())).not.toContain(`${t.version}.previous`);
	});
});
