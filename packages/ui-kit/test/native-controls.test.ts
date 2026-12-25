import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// #1788: Chromium draws parts of native controls (the search clear X, number
// spinners, date and colour pickers, select popups, the summary marker) with
// no hover and the system cursor. The app uses its own components instead.
// An exception goes in `allowed` with the issue that explains it.
const SHARED_SEARCH = "packages/ui-kit/components/search-input.tsx";
const allowed: Record<string, string> = {
	"apps/desktop/src/renderer/database/card/wheel-slider.tsx":
		"#2002: `sr-only`, so Chromium draws nothing; it gives the wheel its keys and its reading",
};

const nativeInput = /type=["'](number|date|time|color|file|range)["']/;
const nativeSelect = /<select\b/;
const search = /type=["']search["']/;
const summary = /<summary\b[^>]*>/g;

function violations(source: string, path: string) {
	const found: string[] = [];
	const lines = source.split("\n");
	lines.forEach((text, index) => {
		const at = `${path}:${index + 1}`;
		const kind = nativeInput.exec(text)?.[1];
		if (kind) found.push(`${at} native input type=${kind}`);
		if (nativeSelect.test(text)) found.push(`${at} native <select>`);
		if (search.test(text) && path !== SHARED_SEARCH)
			found.push(`${at} type="search" without the shared SearchInput`);
	});
	for (const match of source.matchAll(summary)) {
		if (!match[0].includes("[&::-webkit-details-marker]:hidden")) {
			const line = source.slice(0, match.index).split("\n").length;
			found.push(`${path}:${line} <summary> shows its native marker`);
		}
	}
	return found;
}

test("the guard spots native control parts", () => {
	expect(
		violations(
			[
				'<input type="search" value={q} />',
				'<input type="number" />',
				"<select>",
				'<summary className="cursor-pointer">',
				'<summary className="list-none [&::-webkit-details-marker]:hidden">',
			].join("\n"),
			"apps/desktop/src/x.tsx",
		),
	).toEqual([
		'apps/desktop/src/x.tsx:1 type="search" without the shared SearchInput',
		"apps/desktop/src/x.tsx:2 native input type=number",
		"apps/desktop/src/x.tsx:3 native <select>",
		"apps/desktop/src/x.tsx:4 <summary> shows its native marker",
	]);
});

test("desktop and ui-kit draw their own control parts", () => {
	const root = fileURLToPath(new URL("../../../", import.meta.url));
	const files = globSync(
		["apps/desktop/src/**/*.tsx", "packages/ui-kit/components/**/*.tsx"],
		{ cwd: root, exclude: ["**/node_modules/**", "**/dist/**"] },
	);
	expect(files.length).toBeGreaterThan(0);
	const found = files.flatMap((path) =>
		violations(
			readFileSync(join(root, path), "utf8"),
			path.replaceAll("\\", "/"),
		),
	);
	const unexplained = Object.entries(allowed).filter(
		([, issue]) => !/#\d+/.test(issue),
	);
	expect(unexplained).toEqual([]);
	expect(
		found.filter((line) => !((line.split(":")[0] ?? "") in allowed)),
	).toEqual([]);
});
