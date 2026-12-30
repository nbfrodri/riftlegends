import type { MatchContent } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { chemistryPair } from "./chemistry-pair";
import { drafted, ok, run } from "./match-test-fixture";
import { viewMatch } from "./match-view";

type Pair = MatchContent["teams"][number]["chemistry"][number];

const five = (side: string) =>
	["top", "jungle", "mid", "bot", "support"].map((role) => `${side}-${role}`);
const lineups = { blue: five("b"), red: five("r") };
const pair = (side: "b" | "r", a: string, b: string, value: number): Pair => ({
	a: `${side}-${a}`,
	b: `${side}-${b}`,
	value,
});
const of = (blue: Pair[], red: Pair[]) => chemistryPair({ blue, red }, lineups);

describe("the pair behind the chemistry of a game (#1784)", () => {
	test("is the best one of the side with more chemistry", () => {
		expect(
			of(
				[pair("b", "top", "jungle", 60), pair("b", "bot", "support", 85)],
				[pair("r", "mid", "jungle", 55)],
			),
		).toEqual({ favored: "blue", side: "blue", pair: ["b-bot", "b-support"] });
	});

	test("is the rival's worst one when that weighs more", () => {
		expect(
			of(
				[pair("b", "mid", "jungle", 20)],
				[pair("r", "top", "jungle", 55), pair("r", "bot", "support", 60)],
			),
		).toEqual({ favored: "red", side: "blue", pair: ["b-mid", "b-jungle"] });
	});

	test("does not count a pair with someone who did not play", () => {
		expect(of([{ a: "b-top", b: "b-bench", value: 90 }], [])).toBeUndefined();
	});

	test("does not exist when both sides have the same", () => {
		expect(of([], [])).toBeUndefined();
		expect(
			of([pair("b", "top", "jungle", 70)], [pair("r", "top", "jungle", 70)]),
		).toBeUndefined();
	});

	test("swapping the sides swaps the answer", async () => {
		const value = fc.integer({ min: 0, max: 100 });
		const values = fc.tuple(value, value, value);
		const pairs = (side: "b" | "r", [a, b, c]: [number, number, number]) => [
			pair(side, "top", "jungle", a),
			pair(side, "mid", "jungle", b),
			pair(side, "bot", "support", c),
		];
		const other = { blue: "red", red: "blue" } as const;
		await fc.assert(
			fc.property(values, values, (one, two) => {
				const blue = pairs("b", one);
				const red = pairs("r", two);
				const straight = chemistryPair({ blue, red }, lineups);
				const swapped = chemistryPair(
					{ blue: red, red: blue },
					{ blue: lineups.red, red: lineups.blue },
				);
				expect(swapped?.favored).toBe(straight && other[straight.favored]);
			}),
		);
	});
});

test("match.view names the pair on the side the chemistry cause favours", () => {
	const played = ok(run(drafted(), "match.play", {})).state;
	const view = viewMatch(played, { game: 1 });
	if (!("facts" in view)) throw new Error("no game");
	const { chemistry } = view;
	expect(chemistry).toBeDefined();
	const favored = new Set(
		view.facts.flatMap((fact) => {
			if (fact.type !== "match.event") return [];
			const points = fact.causes.find(({ key }) => key === "chemistry")?.points;
			if (!points) return [];
			const other = fact.side === "blue" ? "red" : "blue";
			return [points > 0 ? fact.side : other];
		}),
	);
	expect([...favored]).toEqual([chemistry?.favored]);
});
