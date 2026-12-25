import {
	type AiContent,
	type MatchContent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fictionalContent } from "../ai/fixtures/content";
import { min, SCALE } from "../math";
import { edge } from "./contests/edge";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { playGame } from "./play";
import { gameSecond } from "./player-state";
import { profiles } from "./profile";
import { createMatch, type MatchState } from "./state";

// Matchup knowledge of plan 34 (#906): N6, N7, N15 and N16. In the fictional
// draft forge's mid (glasswake) loses his matchup by 3 and forge's support
// (bronzehook) wins his by 2; top and bot are even.

type Lane = "top" | "mid" | "bot";
type Matchup = AiContent["matchups"][number];

/** Minute 6 has a lane contest in every lane. */
const MINUTE = 6;
const AT = gameSecond(MINUTE, 10);
const LANES = ["top", "mid", "bot"] as const;

/** The content with each listed player's matchup knowledge. */
const knowing = (
	values: Readonly<Record<string, number>>,
	base: MatchContent = fictionalMatchContent,
): MatchContent => ({
	...base,
	players: base.players.map((p) =>
		p.id in values
			? {
					...p,
					attributes: { ...p.attributes, matchupKnowledge: values[p.id] ?? 0 },
				}
			: p,
	),
});
/** Every player of both teams with the same knowledge. */
const everyone = (value: number) =>
	Object.fromEntries(
		["forge", "shoal"].flatMap((team) =>
			ROLES.map((role) => [`${team}-${role}`, value]),
		),
	);
const withMatchups = (matchups: Matchup[]): AiContent => ({
	...fictionalContent,
	matchups,
});

const stateOf = (match: MatchContent, draft: AiContent = fictionalContent) => ({
	...createMatch(matchSetup({ match, draft })),
	minute: MINUTE,
});
const chanceIn = (state: MatchState, lane: Lane) =>
	edge(state, "lane", {}, lane, AT).blue;
const pointsIn = (state: MatchState, lane: Lane) =>
	edge(state, "lane", {}, lane, AT).causes.find(
		(c) => c.key === "matchupKnowledge",
	)?.points ?? 0;

/** `state` with `roles` of `side` down for the whole minute. */
const without = (
	state: MatchState,
	side: Side,
	roles: readonly Role[],
): MatchState => ({
	...state,
	[side]: {
		...state[side],
		players: {
			...state[side].players,
			...Object.fromEntries(
				roles.map((role) => [
					role,
					{ respawnAt: AT + 1000, diedAt: AT - 5, busyUntil: AT - 5 },
				]),
			),
		},
	},
});

describe("the factor of each laner (plan 34)", () => {
	const factorOf = (match: MatchContent, draft = fictionalContent) =>
		profiles(draft, match, matchSetup().blue, matchSetup().red).us.players;

	it("is 50 plus his knowledge over 50 times the size of his role's matchup over 14", () => {
		// Forge's mid loses by 3 and its support wins by 2: the size is what counts.
		const players = factorOf(
			knowing({ "forge-mid": 80, "forge-support": 20, "forge-top": 100 }),
		);
		expect(players.mid.matchupKnowledge).toBe(50 * SCALE + 64_286);
		expect(players.support.matchupKnowledge).toBe(50 * SCALE - 42_857);
		// An even matchup: 50 whatever he knows.
		expect(players.top.matchupKnowledge).toBe(50 * SCALE);
	});

	it("is his knowledge itself from a matchup of 14 on, and never leaves 0–100", () => {
		const lopsided = withMatchups([
			{ champion: "glasswake", against: "waxblade", role: "mid", value: 10 },
			{ champion: "waxblade", against: "glasswake", role: "mid", value: -10 },
		]);
		for (const value of [0, 37, 100]) {
			const players = factorOf(knowing({ "forge-mid": value }), lopsided);
			expect(players.mid.matchupKnowledge).toBe(value * SCALE);
		}
	});

	it("does not count for the jungler", () => {
		// Coalstride beats duskroot by 4 in the jungle.
		const players = factorOf(knowing({ "forge-jungle": 100 }));
		expect(players.jungle.matchupKnowledge).toBe(50 * SCALE);
	});
});

describe("N6 · an even matchup changes nothing", () => {
	const facts = (match: MatchContent, draft: AiContent, seed: number) =>
		playGame(matchSetup({ seed, match, draft })).facts;

	it.each([1, 42, 2026])("in an even top lane (seed %i)", (seed) => {
		const low = knowing({ "forge-top": 0, "shoal-top": 100 });
		const high = knowing({ "forge-top": 100, "shoal-top": 0 });
		expect(facts(low, fictionalContent, seed)).toEqual(
			facts(high, fictionalContent, seed),
		);
	});

	it.each([1, 42, 2026])(
		"with every lane even, knowledge 0 against 100 (seed %i)",
		(seed) => {
			const even = withMatchups([]);
			const play = (value: number) =>
				facts(knowing(everyone(value)), even, seed);
			const split = knowing({
				...everyone(0),
				"shoal-top": 100,
				"shoal-mid": 100,
				"shoal-bot": 100,
				"shoal-support": 100,
			});
			const none = play(0);
			expect(play(100)).toEqual(none);
			expect(facts(split, even, seed)).toEqual(none);
		},
	);

	it("with a laner of the bot lane down on one side, it is still no cause", async () => {
		// A player who is down has no matchup to know: he counts as 50, so an
		// even matchup adds nothing whoever is up (the `numbers` cause says it).
		await fc.assert(
			fc.property(
				fc.array(fc.integer({ min: 0, max: 100 }), {
					minLength: 4,
					maxLength: 4,
				}),
				fc.constantFrom<Role>("bot", "support"),
				fc.boolean(),
				([fb, fs, sb, ss], role, forBlue) => {
					const match = knowing({
						"forge-bot": fb ?? 0,
						"forge-support": fs ?? 0,
						"shoal-bot": sb ?? 0,
						"shoal-support": ss ?? 0,
					});
					const state = without(
						stateOf(match, withMatchups([])),
						forBlue ? "blue" : "red",
						[role],
					);
					expect(pointsIn(state, "bot")).toBe(0);
				},
			),
			{ numRuns: 60 },
		);
	});
});

describe("N7 · an uneven matchup goes to who knows it better", () => {
	const mid = (forge: number, shoal = 60) =>
		stateOf(knowing({ "forge-mid": forge, "shoal-mid": shoal }));

	it("raises the chance of the laner who loses the matchup in his lane", () => {
		expect(chanceIn(mid(80), "mid")).toBeGreaterThan(chanceIn(mid(50), "mid"));
		expect(chanceIn(mid(50), "mid")).toBeGreaterThan(chanceIn(mid(20), "mid"));
	});

	it("raises the chance of the laner who wins the matchup in his lane", () => {
		// Shoal's mid wins the matchup: the more he knows it, the less blue gets.
		expect(chanceIn(mid(60, 90), "mid")).toBeLessThan(
			chanceIn(mid(60, 30), "mid"),
		);
	});

	it("does not change the other lanes", () => {
		for (const lane of ["top", "bot"] as const) {
			expect(chanceIn(mid(100), lane)).toBe(chanceIn(mid(0), lane));
		}
	});

	it("is a cause of the lane contest", () => {
		expect(pointsIn(mid(80), "mid")).toBeGreaterThan(0);
		expect(pointsIn(mid(30), "mid")).toBeLessThan(0);
		expect(pointsIn(mid(80), "top")).toBe(0);
	});

	it("counts bot and support in the bot lane by their weights (6,000 and 4,000)", () => {
		const both = withMatchups([
			{ champion: "copperfin", against: "suncord", role: "bot", value: 7 },
			{ champion: "suncord", against: "copperfin", role: "bot", value: -7 },
			{
				champion: "bronzehook",
				against: "shellward",
				role: "support",
				value: 7,
			},
			{
				champion: "shellward",
				against: "bronzehook",
				role: "support",
				value: -7,
			},
		]);
		const bot = (values: Record<string, number>) =>
			pointsIn(stateOf(knowing(values), both), "bot");
		const even = bot({ "forge-bot": 50, "forge-support": 50 });
		const byBot = bot({ "forge-bot": 100, "forge-support": 50 }) - even;
		const bySupport = bot({ "forge-bot": 50, "forge-support": 100 }) - even;
		expect(byBot).toBeGreaterThan(0);
		expect(byBot * 2).toBe(bySupport * 3);
	});
});

describe("N15 · monotonicity and symmetry (D5)", () => {
	const value = fc.integer({ min: 0, max: 100 });
	const matchup = fc.integer({ min: -10, max: 10 });
	const lane = fc.constantFrom(...LANES);
	const contest = fc.constantFrom(
		"lane",
		"jungle",
		"fight",
		"objective",
		"siege",
	) as fc.Arbitrary<"lane" | "jungle" | "fight" | "objective" | "siege">;
	const draftWith = (mid: number, support: number) =>
		withMatchups([
			{ champion: "glasswake", against: "waxblade", role: "mid", value: mid },
			{
				champion: "bronzehook",
				against: "shellward",
				role: "support",
				value: support,
			},
		]);

	it("more knowledge for a living player never lowers his side's chance", async () => {
		await fc.assert(
			fc.property(
				fc.array(value, { minLength: 5, maxLength: 5 }),
				fc.constantFrom(...ROLES),
				fc.integer({ min: 1, max: 100 }),
				fc.subarray([...ROLES]),
				matchup,
				matchup,
				contest,
				lane,
				fc.boolean(),
				(values, role, more, down, mid, support, name, laneName, forBlue) => {
					const team = forBlue ? "forge" : "shoal";
					const side = forBlue ? "blue" : "red";
					const known = (extra: number) =>
						Object.fromEntries(
							ROLES.map((r, i) => [
								`${team}-${r}`,
								min(100, (values[i] ?? 0) + (r === role ? extra : 0)),
							]),
						);
					const draft = draftWith(mid, support);
					const living = down.filter((r) => r !== role);
					const chance = (extra: number) =>
						edge(
							without(stateOf(knowing(known(extra)), draft), side, living),
							name,
							{},
							laneName,
							AT,
						).blue;
					if (forBlue) expect(chance(more)).toBeGreaterThanOrEqual(chance(0));
					else expect(chance(more)).toBeLessThanOrEqual(chance(0));
				},
			),
			{ numRuns: 120 },
		);
	});

	it("swapping the two laners' knowledge turns the cause around", async () => {
		await fc.assert(
			fc.property(value, value, matchup, (a, b, mid) => {
				const draft = draftWith(mid, 0);
				const ab = stateOf(knowing({ "forge-mid": a, "shoal-mid": b }), draft);
				const ba = stateOf(knowing({ "forge-mid": b, "shoal-mid": a }), draft);
				expect(pointsIn(ab, "mid") + pointsIn(ba, "mid")).toBe(0);
				if (a === b) expect(pointsIn(ab, "mid")).toBe(0);
			}),
			{ numRuns: 80 },
		);
	});
});

describe("N16 · the breakdown names it", () => {
	it("gives the lane events of an uneven matchup the cause matchupKnowledge", () => {
		const { events } = playGame(
			matchSetup({ match: knowing({ "forge-mid": 95, "shoal-mid": 20 }) }),
		);
		// A lane with a laner down goes to the rival on numbers alone.
		const mid = events.filter(
			(e) => e.kind === "lane" && e.zone === "lane-mid" && !e.down,
		);
		expect(mid.length).toBeGreaterThan(0);
		for (const event of mid) {
			expect(event.causes.map((c) => c.key)).toContain("matchupKnowledge");
		}
		const top = events.filter(
			(e) => e.kind === "lane" && e.zone === "lane-top",
		);
		for (const event of top) {
			expect(event.causes.map((c) => c.key)).not.toContain("matchupKnowledge");
		}
	});
});
