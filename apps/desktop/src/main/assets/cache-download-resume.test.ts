import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	etag,
	networkError,
	png,
	response,
	useCacheFixture,
} from "./cache-test-kit";
import { syncLeagueLogos, syncTeamLogos } from "./logos";
import { syncPlayerPhotos } from "./photos";
import { syncSounds } from "./sounds";
import type { AssetTransport } from "./transport";

const ogg = Buffer.from("OggS-a-draft-sound");
const sha256 = (bytes: Buffer) =>
	createHash("sha256").update(bytes).digest("hex");
const cutAt = 7;

/** Sends the first bytes, then the connection drops. */
const cutTransport: AssetTransport = async (url) => {
	const bytes = url.pathname.endsWith(".ogg") ? ogg : png;
	return {
		...response(bytes),
		body: (async function* () {
			yield bytes.subarray(0, cutAt);
			throw networkError("ECONNRESET");
		})(),
	};
};

/** Answers a range request with the rest of the file. */
const resumeTransport = () =>
	vi.fn<AssetTransport>(async (url, headers) => {
		const bytes = url.pathname.endsWith(".ogg") ? ogg : png;
		return headers.Range
			? response(bytes.subarray(cutAt), 206, {
					"content-range": `bytes ${cutAt}-${bytes.length - 1}/${bytes.length}`,
				})
			: response(bytes);
	});

const image = (folder: string) => ({
	id: "first",
	url: `https://static.lolesports.com/${folder}/first.png`,
	size: png.length,
	mime: "image/png",
	sha256: sha256(png),
});

describe("downloads cut halfway (#1363)", () => {
	const t = useCacheFixture();

	it.each([
		["photo", "players", syncPlayerPhotos],
		["team logo", "teams", syncTeamLogos],
		["league logo", "leagues", syncLeagueLogos],
	] as const)(
		"a %s cut halfway resumes from its part on the next sync",
		async (_name, folder, sync) => {
			const sources = [image(folder)];
			await sync(t.profile, sources, cutTransport);
			const fetch = resumeTransport();
			expect(await sync(t.profile, sources, fetch)).toEqual({ failed: [] });
			expect(fetch).toHaveBeenCalledOnce();
			expect(fetch.mock.calls[0]?.[1]).toMatchObject({
				Range: `bytes=${cutAt}-`,
				"If-Range": etag,
			});
		},
	);

	it("a sound cut halfway resumes from its part on the next sync", async () => {
		const sources = [
			{
				id: "pick" as const,
				url: "https://raw.communitydragon.org/16.23/sounds/pick.ogg",
				size: ogg.length,
				sha256: sha256(ogg),
			},
		];
		await syncSounds(t.profile, sources, cutTransport);
		const fetch = resumeTransport();
		expect(await syncSounds(t.profile, sources, fetch)).toEqual({
			failed: [],
		});
		expect(fetch).toHaveBeenCalledOnce();
		expect(fetch.mock.calls[0]?.[1]).toMatchObject({
			Range: `bytes=${cutAt}-`,
			"If-Range": etag,
		});
	});

	it("a finished part of a photo the snapshot has since changed is downloaded again", async () => {
		const old = Buffer.concat([png, Buffer.from("old")]);
		const folder = join(t.profile, "players");
		await mkdir(folder, { recursive: true });
		// Cut after the part was marked complete, before it was renamed.
		await writeFile(join(folder, "first.png.part"), old);
		await writeFile(
			join(folder, "first.png.part.json"),
			JSON.stringify({ size: old.length, sha256: sha256(old), complete: true }),
		);
		const fetch = resumeTransport();
		expect(
			await syncPlayerPhotos(t.profile, [image("players")], fetch),
		).toEqual({ failed: [] });
		expect(fetch).toHaveBeenCalledOnce();
		expect(await readFile(join(folder, "first.png"))).toEqual(png);
	});
});
