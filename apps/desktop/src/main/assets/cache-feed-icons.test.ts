import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
	feedIcons,
	jpeg,
	png,
	response,
	useCacheFixture,
} from "./cache-test-kit";
import { serveAsset } from "./protocol";

describe("main asset cache feed icons (#1270)", () => {
	const t = useCacheFixture();
	const { create, source } = t;

	it("serves the kill and gold icons of the feed from their CommunityDragon PNGs", async () => {
		const asked = new Set<string>();
		t.override = async (url) => {
			asked.add(url.href);
			return undefined;
		};
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		for (const [name, path] of Object.entries(feedIcons)) {
			expect(asked).toContain(`https://raw.communitydragon.org/latest/${path}`);
			const image = await serveAsset(t.profile, {
				method: "GET",
				url: `rift-asset://cdragon/feed/${name}.png`,
			});
			expect(image.status).toBe(200);
			expect(image.headers.get("content-type")).toBe("image/png");
			expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
		}
	});

	it("rejects a feed icon that is not a PNG image", async () => {
		t.override = async (url) =>
			url.pathname === `/latest/${feedIcons.kill}` ? response(jpeg) : undefined;
		expect(await create().sync()).toMatchObject({ state: "error" });
		await expect(readFile(source("current.json"))).rejects.toMatchObject({
			code: "ENOENT",
		});
	});
});
