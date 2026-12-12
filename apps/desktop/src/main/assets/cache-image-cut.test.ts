import { createHash } from "node:crypto";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { png, response, useCacheFixture } from "./cache-test-kit";
import { syncLeagueLogos, syncTeamLogos } from "./logos";
import { syncPlayerPhotos } from "./photos";

describe("image sync after a power cut", () => {
	const t = useCacheFixture();
	it.each([
		["players", syncPlayerPhotos],
		["teams", syncTeamLogos],
		["leagues", syncLeagueLogos],
	] as const)(
		"a %s sync cut halfway does not download again the images it already finished",
		async (folder, sync) => {
			const root = join(t.profile, "live");
			const restart = join(t.profile, "restart");
			const sources = ["first", "second"].map((id) => ({
				id,
				url: `https://static.lolesports.com/${folder}/${id}.png`,
				size: png.length,
				mime: "image/png",
				sha256: createHash("sha256").update(png).digest("hex"),
			}));
			await sync(root, sources, async (url) => {
				if (url.pathname.endsWith("/second.png"))
					await cp(root, restart, { recursive: true });
				return response(png);
			});
			const fetch = vi.fn(async (_url: URL) => response(png));
			expect(await sync(restart, sources, fetch)).toEqual({ failed: [] });
			expect(fetch.mock.calls.map(([url]) => url.href)).toEqual([
				sources[1]?.url,
			]);
		},
	);
});
