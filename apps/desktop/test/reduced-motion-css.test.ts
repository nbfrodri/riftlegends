import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

// Plan 32, A2: "Reduce motion: Always" puts data-motion="reduce" on <html>,
// and every `@media (prefers-reduced-motion)` block must honour it, so none of
// the app's own CSS animations is left out.
const sheets = {
	desktop: new URL("../src/renderer/styles.css", import.meta.url),
	"ui-kit": new URL("../../../packages/ui-kit/styles.css", import.meta.url),
};

const ALLOWED = ':where(:root:not([data-motion="reduce"]))';
const FORCED = ':where([data-motion="reduce"])';

const flat = (css: string) => css.replace(/\s+/g, " ").trim();
const read = (url: URL) =>
	readFileSync(fileURLToPath(url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The text between the brace at `open` and the one that closes it. */
function body(css: string, open: number) {
	let depth = 0;
	for (let at = open; at < css.length; at++) {
		if (css[at] === "{") depth++;
		if (css[at] === "}" && --depth === 0) return css.slice(open + 1, at);
	}
	throw new Error("Unbalanced braces");
}

/** `css` without the at-rules that `start` opens, braces included. */
function without(css: string, start: RegExp) {
	let rest = css;
	for (;;) {
		const at = rest.search(start);
		if (at < 0) return rest;
		const open = rest.indexOf("{", at);
		rest = rest.slice(0, at) + rest.slice(open + body(rest, open).length + 2);
	}
}

const blocks = Object.entries(sheets).flatMap(([sheet, url]) => {
	// The motion-safe and motion-reduce variants have their own test in the ui-kit.
	const css = without(read(url), /@custom-variant motion-[\w-]+\s*\{/);
	return Array.from(
		css.matchAll(
			/@media \(prefers-reduced-motion: (no-preference|reduce)\)\s*\{/g,
		),
		(match) => ({
			sheet,
			css,
			query: match[1],
			body: body(css, (match.index ?? 0) + match[0].length - 1),
		}),
	);
});

describe("plan 32, A2: reduced motion forced from Settings", () => {
	test("finds the four current blocks", () => {
		expect(blocks.length).toBeGreaterThanOrEqual(4);
	});

	test.each(
		blocks.map((block, n) => [
			`${block.sheet} #${n + 1} (${block.query})`,
			block,
		]),
	)("%s honours data-motion", (_, { css, query, body: inside }) => {
		if (query === "no-preference") {
			// Every rule sits under one wrapper that only matches without the mark.
			const rules = flat(without(inside, /@keyframes [\w-]+\s*\{/));
			expect(rules.startsWith(`${ALLOWED} {`)).toBe(true);
			const open = rules.indexOf("{");
			expect(open + body(rules, open).length + 2).toBe(rules.length);
			return;
		}
		// Each reduced rule is repeated for the mark, with the same declarations.
		const rule = flat(inside);
		expect(flat(css)).toContain(`${FORCED} ${rule}`);
	});
});
