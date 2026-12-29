import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DILEMMAS } from "./catalogue";
import { club, beatIt as fact, input, row, split } from "./dilemmas.fixtures";
import { type DilemmaInput, type PastDilemma, pickDilemma } from "./pick";
import type { ClubEvent, Commitment, Situation } from "./shape";

// Which dilemma comes up (plan 55 §2; #2084).

const preseason = (day = 1000): ClubEvent => ({ kind: "preseason", day });
const past = (
	situation: string,
	changes: Partial<PastDilemma> = {},
): PastDilemma => ({
	situation,
	family: "fans",
	season: 2027,
	day: 900,
	...changes,
});
const idOf = (
	situations: readonly Situation[],
	changes: Partial<DilemmaInput> = {},
) =>
	pickDilemma(situations, input({ events: [preseason()], ...changes }))
		?.situation.id;
const optionsOf = (changes: Partial<DilemmaInput>) =>
	pickDilemma(DILEMMAS, input(changes))?.options.map(({ id }) => id);

describe("what brings a dilemma (S1)", () => {
	it("brings none without an event", () => {
		expect(idOf([row("a")])).toBe("a");
		expect(idOf([row("a")], { events: [] })).toBeUndefined();
		expect(idOf([row("a")], { events: [fact()] })).toBeUndefined();
	});

	it("waits a week for its turn and then is forgotten", () => {
		expect(idOf([row("a")], { events: [preseason(987)] })).toBe("a");
		expect(idOf([row("a")], { events: [preseason(986)] })).toBeUndefined();
		expect(idOf([row("a")], { events: [preseason(1001)] })).toBeUndefined();
	});

	const met = { inDanger: true, wages: 6_000_000, nextSplit: split("top4") };
	const unmet = { inDanger: false, wages: 5_000_000, nextSplit: null };
	const factOf = {
		inDanger: "inDanger",
		wagesOverCap: "wages",
		splitLeft: "nextSplit",
	} as const;
	const names = ["inDanger", "wagesOverCap", "splitLeft"] as const;

	it("comes up only if every condition holds", async () => {
		await fc.assert(
			fc.property(
				fc.subarray([...names]),
				fc.subarray([...names]),
				(asked, holding) => {
					const facts = Object.fromEntries(
						names.map((name) => {
							const key = factOf[name];
							return [key, (holding.includes(name) ? met : unmet)[key]];
						}),
					);
					const situation = row("a", {
						when: { event: "preseason", all: asked },
					});
					expect(idOf([situation], { club: club(facts) })).toBe(
						asked.every((name) => holding.includes(name)) ? "a" : undefined,
					);
				},
			),
		);
	});

	it("skips one that would lapse unseen", () => {
		const market = row("a", { until: "windowClose" });
		expect(idOf([market], { reachable: ["windowClose"] })).toBe("a");
		expect(idOf([market], { reachable: ["secondSeries"] })).toBeUndefined();
	});
});

describe("how often (S2, S3)", () => {
	it("opens one at a time, a week apart", () => {
		expect(idOf([row("a")], { open: true })).toBeUndefined();
		expect(idOf([row("a")], { past: [past("b", { day: 994 })] })).toBe(
			undefined,
		);
		expect(idOf([row("a")], { past: [past("b", { day: 993 })] })).toBe("a");
	});

	it("does not repeat the last family", () => {
		const press = past("b", { family: "press" });
		expect(idOf([row("a")], { past: [press] })).toBeUndefined();
		expect(idOf([row("a")], { past: [press, past("c")] })).toBe("a");
	});

	it("rests a pattern for two decisions", () => {
		const bet = row("a", { pattern: "bet" });
		const same = past("b", { pattern: "bet" });
		expect(idOf([bet], { past: [same, past("c")] })).toBeUndefined();
		expect(idOf([bet], { past: [same, past("c"), past("d")] })).toBe("a");
		// Those with no pattern have nothing to rest.
		expect(idOf([row("a")], { past: [past("b")] })).toBe("a");
	});

	it("keeps the tenth of the year for the most important", () => {
		const year = (count: number, season = 2027) =>
			Array.from({ length: count }, (_, n) => past(`p${n}`, { season }));
		const big = row("big", { weight: 3 });
		expect(idOf([row("a")], { past: year(8) })).toBe("a");
		expect(idOf([row("a")], { past: year(9) })).toBeUndefined();
		expect(idOf([big], { past: year(9) })).toBe("big");
		expect(idOf([big], { past: year(10) })).toBeUndefined();
		expect(idOf([row("a")], { past: year(10, 2026) })).toBe("a");
	});

	it("rests a situation for its season and the next", () => {
		const before = (season: number) => ({ past: [past("a", { season })] });
		expect(idOf([row("a")], before(2027))).toBeUndefined();
		expect(idOf([row("a")], before(2026))).toBeUndefined();
		expect(idOf([row("a")], before(2025))).toBe("a");
	});

	it("forgets the last family and pattern after a season without them", () => {
		const money = row("a", { pattern: "money" });
		const before = (season: number) => ({
			past: [past("b", { family: "press", pattern: "money", season })],
		});
		expect(idOf([money], before(2026))).toBeUndefined();
		expect(idOf([money], before(2025))).toBe("a");
	});

	it("brings the Worlds final every year", () => {
		const worlds = row("a", { neverRests: true });
		expect(idOf([worlds], { past: [past("a", { season: 2026 })] })).toBe("a");
	});
});

describe("which one wins (S4)", () => {
	it("takes the most important", () => {
		const rows = [row("a", { weight: 1 }), row("b", { weight: 3 }), row("c")];
		expect(idOf(rows)).toBe("b");
	});

	it("draws a tie by seed, whatever the order of the lists", async () => {
		const rows = ["a", "b", "c", "d"].map((id) => row(id));
		const events = [preseason(), preseason(998)];
		const drawn = new Set<string | undefined>();
		await fc.assert(
			fc.property(
				fc.nat(),
				fc.shuffledSubarray(rows, { minLength: 4 }),
				fc.shuffledSubarray(events, { minLength: 2 }),
				(seed, shuffled, happened) => {
					const first = pickDilemma(rows, input({ seed, events }));
					drawn.add(first?.situation.id);
					expect(
						pickDilemma(shuffled, input({ seed, events: happened })),
					).toEqual(first);
				},
			),
			{ seed: 1 },
		);
		expect(drawn).toEqual(new Set(["a", "b", "c", "d"]));
	});

	it("does not tie the draws of two clubs", () => {
		const rows = [row("a"), row("b")];
		const seeds = Array.from({ length: 40 }, (_, seed) => seed);
		const drawnBy = (id: string) =>
			seeds.map((seed) => idOf(rows, { seed, club: club({ id }) }));
		expect(drawnBy("forge")).not.toEqual(drawnBy("shoal"));
	});
});

describe("options that are possible (S5, S6)", () => {
	it("dares the club to one step above what was asked", () => {
		const picked = pickDilemma(DILEMMAS, input());
		expect(picked?.situation.id).toBe("board-challenge");
		expect(picked?.options[0]?.effects).toEqual([
			{ kind: "transfers", season: "this", share: 800, amount: 320_000 },
			{ kind: "target", target: "top4", harder: true },
		]);
	});

	it.each([
		["the final was asked for", { asked: split("final"), placement: 1 }],
		["it did just what was asked", { placement: 5 }],
	])("does not dare it when %s", (_, changes) => {
		expect(optionsOf({ events: [fact(changes)] })).toBeUndefined();
	});

	it("does not dare it without a split left, or with the final next", () => {
		for (const nextSplit of [null, split("final")])
			expect(optionsOf({ club: club({ nextSplit }) })).toBeUndefined();
	});

	it("skips a step that asks for the same place", () => {
		// Four teams in the playoffs: a top 4 is no more than the playoffs.
		const nextSplit = split("playoffs", 4);
		const picked = pickDilemma(
			DILEMMAS,
			input({
				club: club({ nextSplit }),
				events: [fact({ asked: split("notLast"), placement: 5 })],
			}),
		);
		expect(picked?.options[0]?.effects).toContainEqual({
			kind: "target",
			target: "final",
			harder: true,
		});
	});

	const missed: ClubEvent = { kind: "objectiveMissed", day: 1000 };

	it("moves the objective one step either way", () => {
		const picked = pickDilemma(
			DILEMMAS,
			input({ events: [missed], club: club({ nextSplit: split("top4") }) }),
		);
		const targets = picked?.options.flatMap(({ effects }) =>
			effects.flatMap((effect) =>
				effect.kind === "target" ? [effect.target] : [],
			),
		);
		expect(targets).toEqual(["final", "playoffs", "playoffs"]);
	});

	it("has nothing below not finishing last", () => {
		const nextSplit = split("notLast");
		expect(
			optionsOf({ events: [missed], club: club({ nextSplit }) }),
		).toBeUndefined();
	});

	it("leaves out what the club cannot pay or its league does not allow", () => {
		expect(optionsOf({ club: club({ transfersLeft: 160_000 }) })).toContain(
			"wages",
		);
		expect(optionsOf({ club: club({ transfersLeft: 159_999 }) })).toEqual([
			"accept",
			"no-advance",
		]);
		expect(optionsOf({ club: club({ leagueCap: 5_150_000 }) })).toContain(
			"wages",
		);
		expect(optionsOf({ club: club({ leagueCap: 5_149_999 }) })).not.toContain(
			"wages",
		);
	});

	it("still pays out to a club already over a limit", () => {
		for (const over of [{ transfersLeft: -1 }, { leagueCap: 4_000_000 }])
			expect(optionsOf({ club: club(over) })).toEqual(["accept", "no-advance"]);
	});

	it("never goes against an open promise", () => {
		const signing = (kind: Commitment["kind"]) =>
			row("a", {
				options: [
					...row("a").options,
					{ id: "word", later: { promise: { kind } as Commitment } },
				],
			});
		const offered = (kind: "signStarter" | "noSignings", open: typeof kind) =>
			pickDilemma(
				[signing(kind)],
				input({ events: [preseason()], promises: [open] }),
			)?.options.map(({ id }) => id);
		expect(offered("signStarter", "noSignings")).toEqual(["spend", "save"]);
		expect(offered("noSignings", "signStarter")).toEqual(["spend", "save"]);
		// The same word twice would cost nothing.
		expect(offered("noSignings", "noSignings")).toEqual(["spend", "save"]);
	});

	it("does not ask about someone whose request is waiting", () => {
		const about = (...people: string[]) => ({
			events: [{ ...preseason(), about: people }],
			requests: ["mid"],
		});
		expect(idOf([row("a")], about("top", "mid"))).toBeUndefined();
		expect(idOf([row("a")], about("top"))).toBe("a");
	});
});

describe("two promises at most (P4)", () => {
	const promise = row("a", {
		options: [
			...row("a").options,
			{ id: "word", later: { promise: { kind: "signStarter" } } },
		],
	});
	const having = (...promises: DilemmaInput["promises"]) => ({ promises });

	it("brings no situation that offers a third one", () => {
		expect(idOf([promise])).toBe("a");
		expect(idOf([promise], having("place"))).toBe("a");
		expect(idOf([promise], having("place", "wagesUnderCap"))).toBeUndefined();
		// A bet is a word given too.
		expect(idOf([promise], having("place", "bet"))).toBeUndefined();
	});

	it("still brings those that leave nothing pending", () => {
		expect(idOf([promise, row("b")], having("place", "bet"))).toBe("b");
	});
});

describe("a promise about somebody", () => {
	const renewal = row("a", {
		options: [
			...row("a").options,
			{ id: "word", later: { promise: { kind: "offerRenewal" } } },
		],
	});

	it("needs just one person to keep it with", () => {
		const offered = (...about: string[]) =>
			pickDilemma(
				[renewal],
				input({ events: [{ ...preseason(), about }] }),
			)?.options.map(({ id }) => id);
		expect(offered("top")).toContain("word");
		expect(offered()).not.toContain("word");
		expect(offered("top", "mid")).not.toContain("word");
	});

	it("needs a round left to offer it in", () => {
		const offered = (...outOfRounds: string[]) =>
			pickDilemma(
				[renewal],
				input({ events: [{ ...preseason(), about: ["top"] }], outOfRounds }),
			)?.options.map(({ id }) => id);
		expect(offered("mid")).toContain("word");
		expect(offered("top")).not.toContain("word");
	});
});

describe("bets", () => {
	const bet = row("a", {
		options: [
			...row("a").options,
			{
				id: "bet",
				later: { bet: "qualify", stake: { kind: "transfers", share: 400 } },
			},
		],
	});
	const betAt = (qualify?: number) =>
		pickDilemma(
			[bet],
			input({
				events: [preseason()],
				club: club({ odds: qualify === undefined ? {} : { qualify } }),
			}),
		)?.options.find(({ id }) => id === "bet");

	it("wins its stake as often as it loses it (R4, P5)", () => {
		expect(betAt(3000)?.later).toEqual({
			on: { kind: "bet", on: "qualify", odds: 3000 },
			kept: [
				{ kind: "transfers", season: "this", share: 280, amount: 112_000 },
			],
			broken: [
				{ kind: "transfers", season: "this", share: -120, amount: -48_000 },
			],
		});
	});

	it("is not offered without odds, or with too clear ones", () => {
		expect([1500, 7000].map((odds) => betAt(odds)?.id)).toEqual(["bet", "bet"]);
		for (const odds of [undefined, 1499, 7001])
			expect(betAt(odds)).toBeUndefined();
	});
});
