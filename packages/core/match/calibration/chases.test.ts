import { describe, expect, it } from "vitest";
import { MATCH_CONTESTS, playMatch } from "../loop";
import {
	type Beside,
	baronChoicesBeside,
	baronChoicesOf,
	baronsBeside,
	chasesBeside,
	chasesOf,
	fullTeamsOf,
	wonWithBaron,
} from "./chases";
import { partsOf } from "./parts";
import { FULL_TEAMS } from "./pro-bands";
import { scenario } from "./scenarios";

// What a side does with more players up, beside the pros' (plan 08): how many
// its chases kill (#1983) and how often a won fight turns into a baron
// (#1982, #2005). 4,000 games of the real pool, each share within four standard
// errors of the difference.

const parts = partsOf(4000, 500, (from, to) =>
	Array.from({ length: to - from }, (_, i) => {
		const { state, events } = playMatch(
			scenario(0, from + i, "real"),
			MATCH_CONTESTS,
		);
		return {
			chases: chasesOf(state, events),
			fullTeams: fullTeamsOf(state, events),
			won: wonWithBaron(state, events),
			choices: baronChoicesOf(state, events),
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

it("K10 · the real pool has the pros' fights of five, counting both teams (#1898)", () => {
	const played = games();
	const mean =
		played.reduce((sum, game) => sum + game.fullTeams, 0) / played.length;
	expect(mean).toBeGreaterThanOrEqual(FULL_TEAMS.min);
	expect(mean).toBeLessThanOrEqual(FULL_TEAMS.max);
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

describe("K35 · the team fights with the baron up whose winner takes it, as often as with the pros (#2005)", () => {
	it.each([
		["the first, with one more player up", "first", 1],
		["the first, with two", "first", 2],
		["the first, with three or more", "first", 3],
		["a later one, with one", "later", 1],
		["a later one, with two", "later", 2],
		["a later one, with three or more", "later", 3],
	] as const)("%s", (_, order, lead) => {
		near(
			baronChoicesBeside(
				games().flatMap(({ choices }) => choices),
				order,
				lead,
			),
		);
	});
});
