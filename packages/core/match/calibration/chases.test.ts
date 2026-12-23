import { describe, expect, it } from "vitest";
import { MATCH_CONTESTS, playMatch } from "../loop";
import {
	type Beside,
	baronsBeside,
	chasesBeside,
	chasesOf,
	wonWithBaron,
} from "./chases";
import { partsOf } from "./parts";
import { scenario } from "./scenarios";

// What a side does with more players up, beside the pros' (plan 08): how many
// its chases kill (#1983) and how often a won fight turns into a baron
// (#1982). 4,000 games of the real pool, each share within four standard
// errors of the difference.

const parts = partsOf(4000, 500, (from, to) =>
	Array.from({ length: to - from }, (_, i) => {
		const { state, events } = playMatch(
			scenario(0, from + i, "real"),
			MATCH_CONTESTS,
		);
		return {
			chases: chasesOf(state, events),
			won: wonWithBaron(state, events),
		};
	}),
);
const games = () => parts.flatMap(({ pairs }) => pairs());

const near = ({ mine, pro, variance }: Beside) =>
	expect(
		(mine - pro) ** 2,
		`${(100 * mine).toFixed(1)} % against the pros' ${(100 * pro).toFixed(1)} %`,
	).toBeLessThanOrEqual(16 * variance);

it.each(parts)(
	"plays the games $from to $to",
	({ from, to, pairs }) => {
		expect(pairs()).toHaveLength(to - from);
	},
	120_000,
);

describe("K26 · the chases that kill two or more, as often as with the pros (#1983)", () => {
	it.each([
		["two more players up", "two"],
		["three or more", "three"],
	] as const)("with %s", (_, lead) => {
		near(
			chasesBeside(
				games().flatMap(({ chases }) => chases),
				lead,
			),
		);
	});
});

describe("K35 · the won fights a baron follows within 60 s, as often as with the pros (#1982)", () => {
	it.each([
		["a lone kill", "lone"],
		["two deaths or more", "more"],
	] as const)("after %s", (_, which) => {
		near(
			baronsBeside(
				games().flatMap(({ won }) => won),
				which,
			),
		);
	});
});
