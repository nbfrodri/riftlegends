import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { contrast, DICHROMACIES, simulatedDifference } from "./colour-vision";

const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");

/** The custom properties set inside the first block that `selector` opens. */
function block(selector: string) {
	const start = css.indexOf(`${selector} {`);
	if (start < 0) return {};
	const body = css.slice(start, css.indexOf("}", start));
	return Object.fromEntries(
		Array.from(body.matchAll(/--([\w-]+):\s*([^;]+);/g), ([, name, value]) => [
			name,
			value,
		]),
	) as Record<string, string>;
}

const readTokens = () => block("@theme static");

test("T1: Caja theme matches ADR 0002", () => {
	expect(readTokens()).toMatchObject({
		"color-canvas": "#101420",
		"color-panel": "#191f2f",
		"color-surface": "#222b3e",
		"color-text": "#f4f6ff",
		"color-muted": "#b6c0d2",
		"color-action": "#a8deff",
		"color-on-action": "#101828",
		"color-side-blue": "#88d6ff",
		"color-side-red": "#ff9eab",
		"color-good": "#8fe3a8",
		"color-bad": "#ff8f8f",
		"color-warn": "#ffd27a",
		"radius-control": "2px",
	});
});

/** `color-mix(in srgb, a share, b)` of two `#rrggbb` colours. */
const mix = (a: string, b: string, share: number) =>
	`#${[1, 3, 5]
		.map((at) => {
			const [from, to] = [a, b].map((hex) =>
				Number.parseInt(hex.slice(at, at + 2), 16),
			) as [number, number];
			return Math.round(from * share + to * (1 - share))
				.toString(16)
				.padStart(2, "0");
		})
		.join("")}`;

const BACKGROUNDS = ["canvas", "panel", "surface"] as const;

test("T2: every Caja text/background pair meets AA for normal text", () => {
	const tokens = readTokens();
	const pairs: (readonly [string, string])[] = BACKGROUNDS.flatMap(
		(background) =>
			[
				"text",
				"muted",
				"action",
				"side-blue",
				"side-red",
				"good",
				"bad",
				"warn",
			].map((foreground) => [foreground, background] as const),
	);
	pairs.push(["on-action", "action"]);
	for (const [foreground, background] of pairs) {
		expect(
			contrast(
				tokens[`color-${foreground}`] ?? "",
				tokens[`color-${background}`] ?? "",
			),
			`${foreground} on ${background}`,
		).toBeGreaterThanOrEqual(4.5);
	}
});

// #1658: the soft tones of a win chance mix the strong ones with the text.
test("the soft good and bad come from their tokens and are AA text", () => {
	const tokens = readTokens();
	const text = tokens["color-text"] ?? "";
	for (const tone of ["good", "bad"]) {
		const [, share] =
			tokens[`color-${tone}-soft`]
				?.replace(/\s+/g, "")
				.match(
					new RegExp(
						`^color-mix\\(insrgb,var\\(--color-${tone}\\)(\\d+)%,var\\(--color-text\\)\\)$`,
					),
				) ?? [];
		const soft = mix(tokens[`color-${tone}`] ?? "", text, Number(share) / 100);
		expect(soft).toMatch(/^#[0-9a-f]{6}$/);
		for (const background of BACKGROUNDS)
			expect(
				contrast(soft, tokens[`color-${background}`] ?? ""),
				`${tone}-soft on ${background}`,
			).toBeGreaterThanOrEqual(4.5);
	}
});

// Plan 42, E7: a radar draws up to four series, each with its own colour,
// and its axis labels show their values in it.
test("the four radar series are AA text on every background and differ from each other", () => {
	const tokens = readTokens();
	const series = ["action", "warn", "series-3", "series-4"].map(
		(name) => tokens[`color-${name}`] ?? "",
	);
	expect(series.every((value) => value.startsWith("#"))).toBe(true);
	expect(new Set(series).size).toBe(4);
	for (const colour of series)
		for (const background of BACKGROUNDS)
			expect(
				contrast(colour, tokens[`color-${background}`] ?? ""),
				`${colour} on ${background}`,
			).toBeGreaterThanOrEqual(4.5);
});

/** ΔE from which two touching parts of a bar read as two colours. */
const DISTINCT = 15;

// Plan 30, U1 (#1622): money spent, waiting for an answer, free or over the
// cap. The parts that touch in a bar stay apart in any colour vision.
test("the colours of money meet AA under dark text and stay apart where they touch", () => {
	const tokens = readTokens();
	const colour = (name: string) => tokens[`color-${name}`] ?? "";
	for (const name of ["spent", "series-3", "good", "bad"]) {
		expect(
			contrast(colour("on-action"), colour(name)),
			name,
		).toBeGreaterThanOrEqual(4.5);
		expect(contrast(colour(name), colour("panel"))).toBeGreaterThanOrEqual(3);
	}
	for (const [one, other] of [
		["spent", "series-3"],
		["spent", "good"],
		["spent", "bad"],
		["series-3", "good"],
	] as const)
		for (const kind of DICHROMACIES)
			expect(
				simulatedDifference(colour(one), colour(other), kind),
				`${one} and ${other}, ${kind}`,
			).toBeGreaterThanOrEqual(DISTINCT);
});

// Plan 32, A3 and A4: Settings > Accessibility marks <html data-palette="cvd">
// and that block swaps only the red side for an orange one.
describe("colour-blind side palette", () => {
	const theme = readTokens();
	const cvd = block('html[data-palette="cvd"]');
	const sides = (palette: Record<string, string>) =>
		[
			palette["color-side-blue"] ?? theme["color-side-blue"] ?? "",
			palette["color-side-red"] ?? theme["color-side-red"] ?? "",
		] as const;

	test("A3: redefines only the red side, to orange; blue stays", () => {
		expect(cvd).toEqual({ "color-side-red": "#ffb35c" });
	});

	test("A3: the theme keeps its variables, so every side utility follows them", () => {
		// `@theme inline` would paste the values into the utilities.
		expect(css).not.toMatch(/@theme\s+inline/);
	});

	test("A4: both sides meet AA on canvas, panel and surface", () => {
		for (const side of sides(cvd))
			for (const background of BACKGROUNDS)
				expect(
					contrast(side, theme[`color-${background}`] ?? ""),
					`${side} on ${background}`,
				).toBeGreaterThanOrEqual(4.5);
	});

	test("A4: the sides stay ≥ 60 apart (ΔE) with protanopia, deuteranopia and tritanopia", () => {
		const [blue, red] = sides(cvd);
		for (const kind of DICHROMACIES)
			expect(simulatedDifference(blue, red, kind), kind).toBeGreaterThanOrEqual(
				60,
			);
	});

	test("A4: why it exists: the default sides are only 28 apart with protanopia", () => {
		const [blue, red] = sides(theme);
		expect(simulatedDifference(blue, red, "protanopia")).toBeLessThan(30);
	});
});
