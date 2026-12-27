import { createHash } from "node:crypto";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "./fixtures";

const pixel = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=",
	"base64",
);
const jpegPixel = Buffer.from(
	"/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AQH//2Q==",
	"base64",
);

test("the renderer can load an active cached image and cannot load outside the cache", async ({
	appWindow,
}, testInfo) => {
	const profile = testInfo.outputPath("profile");
	const source = join(profile, "assets", "cdragon");
	const active = join(source, "1.2");
	await mkdir(join(active, "champions"), { recursive: true });
	await writeFile(join(active, "champions", "Ahri.png"), pixel);
	await mkdir(join(active, "tiles"));
	await writeFile(join(active, "tiles", "Ahri.jpg"), jpegPixel);
	await writeFile(join(profile, "outside.png"), pixel);
	await writeFile(join(source, "current.json"), '{"version":"1.2"}');
	await symlink(profile, join(active, "linked"), "junction");

	const loadWidth = (path: string) =>
		appWindow.evaluate(async (url) => {
			const image = new Image();
			image.src = url;
			try {
				await image.decode();
				return image.naturalWidth;
			} catch {
				return 0;
			}
		}, `rift-asset://cdragon/${path}`);

	expect(await loadWidth("champions/Ahri.png")).toBe(1);
	expect(await loadWidth("tiles/Ahri.jpg")).toBe(1);
	expect(await loadWidth("../../../outside.png")).toBe(0);
	expect(await loadWidth("%2e%2e%2f%2e%2e%2f%2e%2e%2foutside.png")).toBe(0);
	expect(await loadWidth("linked/outside.png")).toBe(0);
});

test("the renderer can query cache status and receive sync progress", async ({
	appWindow,
}) => {
	await expect
		.poll(() => appWindow.evaluate(() => window.riftlegends.assets.status()))
		.toEqual({ state: "missing" });
	expect(
		await appWindow.evaluate(() => window.riftlegends.assets.champions()),
	).toBeNull();
	expect(
		await appWindow.evaluate(async () => {
			const assets = window.riftlegends.assets;
			const progress: unknown[] = [];
			const unsubscribe = assets.subscribe((event) => progress.push(event));
			const result = await assets.sync();
			unsubscribe();
			return { progress, result };
		}),
	).toEqual({
		progress: [{ completed: 0, total: 0 }],
		result: { state: "missing" },
	});
});

test("#2151 loads a verified crest and refreshes the same path after replacement", async ({
	appWindow,
}, testInfo) => {
	const root = testInfo.outputPath("profile", "assets", "logos");
	const path = "teams/example.png";
	await mkdir(join(root, "teams"), { recursive: true });
	async function install(bytes: Buffer) {
		const sha256 = createHash("sha256").update(bytes).digest("hex");
		const teams = { Example: { path, sha256, size: bytes.length } };
		await writeFile(join(root, path), bytes);
		await writeFile(join(root, "manifest.json"), JSON.stringify({ teams }));
		return appWindow.evaluate(async () => {
			const logos = await window.riftlegends.assets.teamLogos();
			const image = new Image();
			image.src = logos.Example ?? "";
			await image.decode();
			return image.src;
		});
	}

	const first = await install(pixel);
	const next = await install(Buffer.concat([pixel, Buffer.from("v2")]));
	expect(next).not.toBe(first);
});
