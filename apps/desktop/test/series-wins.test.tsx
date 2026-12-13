import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { SeriesWins } from "../src/renderer/draft/series-wins";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const t1 = (wins: number) => ({ name: "T1", wins, side: "blue" as const });
const gen = (wins: number) => ({ name: "Gen.G", wins, side: "red" as const });

const segments = (team: string) => [
	...document.querySelectorAll(`[data-wins="${team}"] [data-segment]`),
];
const filled = (team: string) =>
	segments(team).filter((segment) => segment.hasAttribute("data-won"));

describe.each([
	["bo1", 1],
	["bo3", 2],
	["bo5", 3],
] as const)("%s", (format, needed) => {
	test(`gives each team ${needed} segments, all empty at 0`, async () => {
		await renderInLocale(
			<SeriesWins format={format} left={t1(0)} right={gen(0)} />,
		);
		expect(segments("T1")).toHaveLength(needed);
		expect(segments("Gen.G")).toHaveLength(needed);
		expect(filled("T1")).toHaveLength(0);
		expect(filled("Gen.G")).toHaveLength(0);
	});

	test("fills every segment of the team that won the series", async () => {
		await renderInLocale(
			<SeriesWins format={format} left={t1(needed - 1)} right={gen(needed)} />,
		);
		expect(filled("Gen.G")).toHaveLength(needed);
		expect(filled("T1")).toHaveLength(needed - 1);
	});
});

test("a partial score fills one segment per win, in the colour of the team's side", async () => {
	await renderInLocale(<SeriesWins format="bo5" left={t1(2)} right={gen(1)} />);
	expect(filled("T1")).toHaveLength(2);
	expect(filled("Gen.G")).toHaveLength(1);
	expect(segments("T1").map((s) => s.hasAttribute("data-won"))).toEqual([
		false,
		true,
		true,
	]);
	expect(segments("Gen.G").map((s) => s.hasAttribute("data-won"))).toEqual([
		true,
		false,
		false,
	]);
	for (const segment of filled("T1"))
		expect(segment.className).toMatch(/\bbg-side-blue\b/);
	for (const segment of filled("Gen.G"))
		expect(segment.className).toMatch(/\bbg-side-red\b/);
	for (const segment of segments("T1").filter(
		(b) => !b.hasAttribute("data-won"),
	))
		expect(segment.className).not.toMatch(/\bbg-side-/);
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

// #1499: the digits sit between the lanes in every phase, with an en dash
// between spaces; a screen reader hears «2 to 1».
test.each([
	["en-US", "Series: T1 2 to 1 Gen.G, best of 5"],
	["es-ES", "Serie: T1 2 a 1 Gen.G, al mejor de 5"],
])(
	"shows the digits between the lanes and names the score in %s",
	async (locale, name) => {
		await renderInLocale(
			<SeriesWins format="bo5" left={t1(2)} right={gen(1)} />,
			locale,
		);
		const score = screen.getByRole("img", { name });
		expect(score.textContent).toBe("2 – 1");
		const lanes = [...score.children].map(
			(child) => child.getAttribute("data-wins") ?? child.textContent,
		);
		expect(lanes).toEqual(["T1", "2 – 1", "Gen.G"]);
	},
);
