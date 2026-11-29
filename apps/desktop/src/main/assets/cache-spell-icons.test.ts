import { readFile } from "node:fs/promises";
import { SPELLS } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	jpeg,
	png,
	response,
	spellIcons,
	useCacheFixture,
} from "./cache-test-kit";
import { serveAsset } from "./protocol";

describe("main asset cache summoner spell icons (#374)", () => {
	const t = useCacheFixture();
	const { create, source } = t;

	it("covers every spell of the match", () => {
		expect(Object.keys(spellIcons).sort()).toEqual([...SPELLS].sort());
	});

	it("serves each spell icon from its fixed CommunityDragon PNG", async () => {
		const asked = new Set<string>();
		t.override = async (url) => {
			if (url.pathname.includes("/spells/icons2d/")) asked.add(url.href);
			return undefined;
		};
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		for (const [spell, path] of Object.entries(spellIcons)) {
			expect(asked).toContain(`https://raw.communitydragon.org/latest/${path}`);
			const image = await serveAsset(t.profile, {
				method: "GET",
				url: `rift-asset://cdragon/spells/${spell}.png`,
			});
			expect(image.status).toBe(200);
			expect(image.headers.get("content-type")).toBe("image/png");
			expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
		}
	});

	it("rejects a spell icon that is not a PNG image", async () => {
		t.override = async (url) =>
			url.pathname === `/latest/${spellIcons.flash}`
				? response(jpeg)
				: undefined;
		expect(await create().sync()).toMatchObject({ state: "error" });
		await expect(readFile(source("current.json"))).rejects.toMatchObject({
			code: "ENOENT",
		});
	});
});
