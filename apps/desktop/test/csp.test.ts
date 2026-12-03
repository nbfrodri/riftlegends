import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("restricts the renderer to local resources, cached asset images and the bundled music", () => {
	const html = readFileSync(
		new URL("../src/renderer/index.html", import.meta.url),
		"utf8",
	);
	const policy = html.match(
		/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i,
	)?.[1];
	expect(
		policy
			?.split(";")
			.map((directive) => directive.trim())
			.filter(Boolean)
			.sort(),
	).toEqual([
		"base-uri 'none'",
		"default-src 'none'",
		"font-src 'self'",
		"form-action 'none'",
		"img-src 'self' rl-asset: rift-asset:",
		// The background music plays from its bundled files (#835).
		"media-src 'self'",
		"script-src 'self'",
		"style-src 'self'",
	]);
});

test("loads styles only from the page's stylesheet link", () => {
	// In dev, Vite injects a stylesheet imported from a module as an inline
	// <style>, which `style-src 'self'` blocks (issue #226).
	const root = new URL("../src/renderer/", import.meta.url);
	const importsCss = readdirSync(root, { recursive: true, encoding: "utf8" })
		.filter((file) => /\.tsx?$/.test(file))
		.filter((file) =>
			/import\s+(?:[^"';]+from\s+)?["'][^"']+\.css["']/.test(
				readFileSync(new URL(file, root), "utf8"),
			),
		);
	expect(importsCss).toEqual([]);
});
