import { readFile, rm, writeFile } from "node:fs/promises";
import { DRAKES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	jpeg,
	networkError,
	png,
	response,
	useCacheFixture,
} from "./cache-test-kit";
import { serveAsset } from "./protocol";

const upstream = (drake: string) =>
	`/latest/game/assets/ux/scoreboard/_${drake}drake.png`;

describe("#2142: the icon of each dragon type", () => {
	const t = useCacheFixture();
	const { create, source } = t;
	const ready = () => ({ state: "ready", version: t.version });
	const asked = () => t.requests.map(({ url }) => url.pathname);
	const served = (drake: string) =>
		serveAsset(t.profile, {
			method: "GET",
			url: `rift-asset://cdragon/drakes/${drake}.png`,
		});
	const readManifest = async () =>
		JSON.parse(await readFile(source(t.version, "manifest.json"), "utf8"));

	/** A complete cache made before these icons. */
	async function installedBefore() {
		await create().sync();
		const { drakes: _flag, ...manifest } = await readManifest();
		for (const drake of DRAKES) delete manifest.files[`drakes/${drake}.png`];
		await rm(source(t.version, "drakes"), { recursive: true });
		await writeFile(
			source(t.version, "manifest.json"),
			JSON.stringify(manifest),
		);
		t.requests = [];
	}

	it("serves the scoreboard icon of the six types", async () => {
		expect(await create().sync()).toEqual(ready());
		for (const drake of DRAKES) {
			expect(asked()).toContain(upstream(drake));
			const image = await served(drake);
			expect(image.status).toBe(200);
			expect(image.headers.get("content-type")).toBe("image/png");
			expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
		}
	});

	it("a cache from before them downloads only the six icons", async () => {
		await installedBefore();
		expect(await create().sync()).toEqual(ready());
		expect(asked().sort()).toEqual(
			["/api/versions.json", ...DRAKES.map(upstream)].sort(),
		);
		for (const drake of DRAKES) expect((await served(drake)).status).toBe(200);

		// Complete now: the next start asks for nothing else.
		t.requests = [];
		expect(await create().sync()).toEqual(ready());
		expect(asked()).toEqual(["/api/versions.json"]);
	});

	it("a cache from before them still opens offline", async () => {
		await installedBefore();
		t.override = async () => {
			throw networkError("ENETUNREACH");
		};
		expect(await create().sync(true)).toEqual(ready());
		expect((await served("ocean")).status).toBe(404);
	});

	it("an icon the server no longer has is skipped and not asked for again", async () => {
		t.override = async (url) =>
			url.pathname === upstream("cloud") ? response("", 404) : undefined;
		expect(await create().sync()).toEqual(ready());
		expect((await served("cloud")).status).toBe(404);
		expect((await served("ocean")).status).toBe(200);
		t.requests = [];
		expect(await create().sync()).toEqual(ready());
		expect(asked()).toEqual(["/api/versions.json"]);
	});

	it.each([
		["a server error", () => response("", 500)],
		["a file that is not a PNG", () => response(jpeg)],
	])(
		"%s leaves the installed cache as it was, to try again",
		async (_, bad) => {
			await installedBefore();
			t.override = async (url) =>
				url.pathname === upstream("cloud") ? bad() : undefined;
			expect(await create().sync(true)).toEqual(ready());
			expect((await readManifest()).drakes).toBeUndefined();

			t.override = undefined;
			expect(await create().sync()).toEqual(ready());
			expect((await served("cloud")).status).toBe(200);
		},
	);

	it.each([
		["a server error", () => response("", 500)],
		["a file that is not a PNG", () => response(jpeg)],
	])("%s does not stop a first install", async (_, bad) => {
		t.override = async (url) =>
			url.pathname === upstream("cloud") ? bad() : undefined;
		expect(await create().sync()).toEqual(ready());
		expect((await readManifest()).drakes).toBeUndefined();

		// The next sync adds them, and downloads no other art.
		t.override = undefined;
		t.requests = [];
		expect(await create().sync()).toEqual(ready());
		expect(["/api/versions.json", ...DRAKES.map(upstream)]).toEqual(
			expect.arrayContaining(asked()),
		);
		for (const drake of DRAKES) expect((await served(drake)).status).toBe(200);
	});

	it("losing the network on an icon keeps a first install unfinished", async () => {
		t.override = async (url) => {
			if (url.pathname === upstream("cloud")) throw networkError("ECONNRESET");
			return undefined;
		};
		expect(await create().sync()).toEqual({ state: "missing" });
	});

	it("a damaged icon is downloaded again alone", async () => {
		await create().sync();
		await writeFile(source(t.version, "drakes", "ocean.png"), "broken");
		t.requests = [];
		expect(await create().sync()).toEqual(ready());
		expect(asked()).toEqual(["/api/versions.json", upstream("ocean")]);
		expect((await served("ocean")).status).toBe(200);
	});
});
