import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { SeriesWins } from "../src/renderer/draft/series-wins";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// #873: the series score as win boxes, as on LoL broadcasts. Each team gets
// as many boxes as the wins it needs; a won game fills one with the team's
// side colour. No number is shown; screen readers hear the score in words.
const t1 = (wins: number) => ({ name: "T1", wins, side: "blue" as const });
const gen = (wins: number) => ({ name: "Gen.G", wins, side: "red" as const });

const boxes = (team: string) => [
	...document.querySelectorAll(`[data-wins="${team}"] [data-box]`),
];
const filled = (team: string) =>
	boxes(team).filter((box) => box.hasAttribute("data-won"));

describe.each([
	["bo1", 1],
	["bo3", 2],
	["bo5", 3],
] as const)("%s", (format, needed) => {
	test(`gives each team ${needed} boxes, all empty at 0`, async () => {
		await renderInLocale(
			<SeriesWins format={format} left={t1(0)} right={gen(0)} />,
		);
		expect(boxes("T1")).toHaveLength(needed);
		expect(boxes("Gen.G")).toHaveLength(needed);
		expect(filled("T1")).toHaveLength(0);
		expect(filled("Gen.G")).toHaveLength(0);
	});

	test("fills every box of the team that won the series", async () => {
		await renderInLocale(
			<SeriesWins format={format} left={t1(needed - 1)} right={gen(needed)} />,
		);
		expect(filled("Gen.G")).toHaveLength(needed);
		expect(filled("T1")).toHaveLength(needed - 1);
	});
});

test("a partial score fills one box per win, in the colour of the team's side", async () => {
	await renderInLocale(<SeriesWins format="bo5" left={t1(2)} right={gen(1)} />);
	expect(filled("T1")).toHaveLength(2);
	expect(filled("Gen.G")).toHaveLength(1);
	for (const box of filled("T1"))
		expect(box.className).toMatch(/\bbg-side-blue\b/);
	for (const box of filled("Gen.G"))
		expect(box.className).toMatch(/\bbg-side-red\b/);
	for (const box of boxes("T1").filter((b) => !b.hasAttribute("data-won")))
		expect(box.className).not.toMatch(/\bbg-side-/);
});

test("without a side (before the sides are chosen) the wins are neutral", async () => {
	await renderInLocale(
		<SeriesWins
			format="bo3"
			left={{ ...t1(1), side: null }}
			right={{ ...gen(0), side: null }}
		/>,
	);
	expect(filled("T1")).toHaveLength(1);
	expect(filled("T1")[0]?.className).not.toMatch(/side-(?:blue|red)/);
});

test("shows no number and reads the score in words", async () => {
	await renderInLocale(<SeriesWins format="bo5" left={t1(2)} right={gen(1)} />);
	const visual = document.querySelector("[data-wins-boxes]");
	expect(visual?.getAttribute("aria-hidden")).toBe("true");
	expect(visual?.textContent).toBe("");
	expect(screen.getByText("T1 2, Gen.G 1, best of 5")).toBeTruthy();
	cleanup();
	await renderInLocale(
		<SeriesWins format="bo3" left={t1(0)} right={gen(1)} />,
		"es-ES",
	);
	expect(screen.getByText("T1 0, Gen.G 1, al mejor de 3")).toBeTruthy();
});
