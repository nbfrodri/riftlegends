import { readFile, writeFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { networkError, useCacheFixture } from "./cache-test-kit";
import { serveAsset } from "./protocol";

const cut = vi.hoisted(() => ({ target: "", step: 0, after: 0 }));
vi.mock("node:fs/promises", async (original) => {
	const fs = await original<typeof import("node:fs/promises")>();
	function step(path: unknown) {
		if (
			cut.target &&
			(path === cut.target || path === cut.target + ".previous") &&
			++cut.step === cut.after
		)
			throw new Error("Power cut");
	}
	return {
		...fs,
		rm: async (...args: Parameters<typeof fs.rm>) => {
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
});
