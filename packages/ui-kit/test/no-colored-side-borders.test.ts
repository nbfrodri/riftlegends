import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// #871: no coloured line on one side of a box, top or edge, anywhere in the
// app. Panels keep their thin full border (or none) and the side reads from
// the logo, the side label or the colour of the name. Thin neutral dividers
// (`border-line border-t`) stay, and so does the thick neutral rule between
// starters and substitutes (`border-t-2 border-t-muted`).
const SIDE = "[trblsexy]";
const neutral = /^(?:line|muted|transparent|canvas|panel|surface|bg)$/;
const variants = String.raw`(?:[\w-]*(?:\[[^\]\s]*\])?[\w-]*:)*`;
const token = (body: string) =>
	new RegExp(
		String.raw`(?:^|[\s"'\`{(])(${variants}${body})(?=[\s"'\`})]|$)`,
		"g",
	);

// A one-side border wider than 1 px: `border-t-2`, `border-l-[3px]`.
const thickSide = token(
	String.raw`border-${SIDE}-(?:[2-9]|\d{2,}|\[[^\]\s]*\])`,
);
// A one-side border colour: `border-t-action`, `border-l-(--side)`.
const sideColor = token(
	String.raw`border-${SIDE}-(?:[a-z][\w-]*|\([^)\s]*\))(?:\/\d+)?`,
);
// A thin one-side border and a whole-border colour on the same line.
const thinSide = token(`border-${SIDE}`);
const wholeColor = token(
	String.raw`border-(?:[a-z][\w-]*|\([^)\s]*\))(?:\/\d+)?`,
);
const fullWidth = token(String.raw`border(?:-[0-9]+|-\[[^\]\s]*\])?`);
// A line drawn on one side with an inset shadow: `shadow-[inset_3px_0_…]`.
const insetSide = token(
	String.raw`shadow-\[inset_(-?[\d.]+(?:px)?)_(-?[\d.]+(?:px)?)[^\]\s]*\]`,
);
// The same in CSS or in a style object.
const cssSide =
	/\bborder-(?:top|right|bottom|left|inline|block)[\w-]*\s*:\s*([^;}\n]+)|\bborder(?:Top|Right|Bottom|Left|Inline|Block)\w*\s*:\s*([^,}\n]+)/g;
const cssInset =
	/box-shadow\s*:\s*inset\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?/g;

const utility = (token: string) => token.split(":").at(-1) ?? "";
const sideOf = (token: string) => utility(token).slice(7, 8);
const colorOf = (token: string) =>
	utility(token)
		.replace(/^border-(?:[trblsexy]-)?/, "")
		.replace(/\/\d+$/, "");
const isNeutral = (color: string) => neutral.test(color);
// Whole-border utilities that set no colour.
const notColor =
	/^(?:[trblsexy]|[trblsexy]-.*|separate|collapse|spacing.*|solid|dashed|dotted|double|hidden|none)$/;
const isWidth = (color: string) => /^(?:\d+|\[[\d.]+px\]|px)$/.test(color);

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function lineViolations(line: string) {
	const found: string[] = [];
	const neutralSides = new Set(
		[...line.matchAll(sideColor)]
			.map(([, t = ""]) => t)
			.filter((t) => isNeutral(colorOf(t)))
			.map(sideOf),
	);
	for (const [, t = ""] of line.matchAll(thickSide))
		if (!/\[[^\]]*px\]$|-\d+$/.test(t) || !neutralSides.has(sideOf(t)))
			found.push(t);
	for (const [, t = ""] of line.matchAll(sideColor)) {
		const color = colorOf(t);
		if (!isWidth(color) && !isNeutral(color) && !found.includes(t))
			found.push(t);
	}
	const thin = [...line.matchAll(thinSide)].map(([, t = ""]) => t);
	const colored = [...line.matchAll(wholeColor)]
		.map(([, t = ""]) => t)
		.filter((t) => {
			const color = colorOf(t);
			return (
				!notColor.test(utility(t).slice(7)) &&
				!isWidth(color) &&
				!isNeutral(color)
			);
		});
	const full = [...line.matchAll(fullWidth)].some(
		([, t = ""]) => !/^border-[trblsexy]/.test(utility(t)),
	);
	if (thin.length > 0 && colored.length > 0 && !full)
		found.push(`${thin[0]} ${colored[0]}`);
	for (const [, t = "", x = "0", y = "0"] of line.matchAll(insetSide))
		if ((Number.parseFloat(x) === 0) !== (Number.parseFloat(y) === 0))
			found.push(t);
	for (const [match, css = "", style = ""] of line.matchAll(cssSide)) {
		const value = (css || style).trim();
		if (
			!/^(?:["']?(?:none|0|0px|transparent)["']?|.*--color-(?:line|muted).*)$/.test(
				value,
			)
		)
			found.push(match.trim());
	}
	for (const [match, x = "0", y = "0"] of line.matchAll(cssInset))
		if ((Number.parseFloat(x) === 0) !== (Number.parseFloat(y) === 0))
			found.push(match.trim());
	return found;
}

function violations(source: string) {
	return source
		.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "")
		.split("\n")
		.flatMap(lineViolations);
}

test("the guard spots coloured side borders and side stripes", () => {
	expect(
		violations(
			[
				'"border-t-[3px] bg-panel border-side-blue"',
				'"border-action border-l-2 font-bold"',
				'"border border-line border-t-[3px] border-t-action"',
				'"border-(--side) border-t"',
				'"hover:border-l-action"',
				'"shadow-[inset_2px_0_0_var(--color-action)] data-[active=true]:[&>td:first-child]:shadow-[inset_3px_0_var(--color-action)]"',
				".x { border-left: 3px solid var(--color-action); box-shadow: inset 0 2px red }",
				"style={{ borderTopColor: color }}",
			].join("\n"),
		),
	).toEqual([
		"border-t-[3px]",
		"border-l-2",
		"border-t-[3px]",
		"border-t-action",
		"border-t border-(--side)",
		"hover:border-l-action",
		"shadow-[inset_2px_0_0_var(--color-action)]",
		"data-[active=true]:[&>td:first-child]:shadow-[inset_3px_0_var(--color-action)]",
		"border-left: 3px solid var(--color-action)",
		"box-shadow: inset 0 2px",
		"borderTopColor: color",
	]);
});

test("the guard lets neutral dividers and full borders through", () => {
	expect(
		violations(
			[
				'"border-line border-t first:border-t-0"',
				'"border-line border-b border-t-2 border-t-muted"',
				'"border-2 border-action border-l-0"',
				'"border border-line hover:border-action aria-pressed:ring-action"',
				'"rounded-t-control border border-transparent data-active:border-line data-active:border-b-canvas"',
				'"data-[side=bottom]:border-t data-[side=bottom]:border-l border-line"',
				'"shadow-[inset_0_0_0_2px_var(--color-action)] shadow-[0_12px_32px_rgb(0_0_0/0.45)]"',
				// A side gradient in a notice is allowed (#871): it is not a line.
				'"bg-panel bg-linear-to-r from-side-blue/25 to-transparent"',
				".x { border: 2px solid var(--color-action); border-top: none; box-shadow: inset 0 0 0 2px red }",
			].join("\n"),
		),
	).toEqual([]);
});

// The scan reads and matches every source file: it runs once, when the file
// loads, so a busy machine cannot push the test past its limit (#1304).
const root = fileURLToPath(new URL("../../../", import.meta.url));
const files = globSync(
	["apps/desktop/src/**/*.{ts,tsx,css}", "packages/ui-kit/**/*.{ts,tsx,css}"],
	{ cwd: root, exclude: ["**/node_modules/**", "**/dist/**", "**/test/**"] },
);
const found = files.flatMap((path) =>
	violations(readFileSync(join(root, path), "utf8")).map(
		(token) => `${path}: ${token}`,
	),
);

test("no desktop or ui-kit box has a coloured border or stripe on one side", () => {
	expect(files.length).toBeGreaterThan(0);
	expect(found).toEqual([]);
});
