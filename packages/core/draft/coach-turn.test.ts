import {
	type DraftView,
	draftFacts,
	type MatchContent,
	PERSONALITIES,
	ROLES,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fictionalContent } from "../ai/fixtures/content";
import { canAssign } from "../ai/positions";
import { fictionalMatchContent } from "../match/fixtures/content";
import type { Fact } from "../server/dispatcher";
import { sideChoices } from "../test/take-sides";
import { aiTurn } from "./ai-turn";
import {
	coachActs,
	draftGame,
	draftUntil,
	playOut,
	USER,
	type UserSeries,
	userSeries,
} from "./user-series.fixtures";

/** Match content with another coach for the user's team, or none. */
const withCoach = (
	coach: MatchContent["teams"][number]["coach"] | null,
): MatchContent => ({
	...fictionalMatchContent,
	teams: fictionalMatchContent.teams.flatMap((team) => {
		if (team.id !== USER) return [team];
		return coach ? [{ ...team, coach }] : [];
	}),
});

/** What the user's coach decides in the team's first ban. */
function firstBan(match: MatchContent) {
	const series = userSeries({ match });
	draftUntil(series, ({ team, action }) => team === USER && action === "ban");
	return series.send("draft.ai", { coach: true });
}

/**
 * A series as it was played, whoever drafted: without who drafted each team,
 * and the lineups by team, because the rival shows its own before the user.
 */
const played = (facts: readonly Fact[]) => {
	const isLineup = ({ type }: Fact) => type === "draft.rolesAssigned";
	const plain = facts.map(({ position: _, ...fact }) =>
		fact.type === "series.started" ? { ...fact, ai: undefined } : fact,
	);
	return {
		flow: plain.filter((fact) => !isLineup(fact as Fact)),
		lineups: plain
			.filter((fact) => isLineup(fact as Fact))
			.map((fact) => JSON.stringify(fact))
			.sort(),
	};
};

const championOf = (id: string) =>
	fictionalContent.champions.find(
		(champion) => champion.id === id,
	) as (typeof fictionalContent.champions)[number];

const points = (
	components: readonly { readonly key: string; readonly points: number }[],
	key: string,
) => components.find((component) => component.key === key)?.points;

describe("draft.ai with the user's coach (plan 59)", () => {
	it("N1: resolves every kind of turn of the user, with its breakdown", () => {
		const series = userSeries();
		const seen = new Map<string, string[]>();
		playOut(series, (_, { turn }) => {
			const facts = series.send("draft.ai", { coach: true });
			for (const fact of facts) {
				expect(draftFacts.schema.safeParse(fact).error).toBeUndefined();
				if ("team" in fact) expect(fact.team).toBe(USER);
			}
			seen.set(
				turn?.action as string,
				facts.map(({ type }) => type).filter((type) => type !== "game.started"),
			);
		});
		expect(Object.fromEntries(seen)).toEqual({
			side: ["ai.sideDecided", "side.chosen"],
			ban: ["ai.decided", "draft.banned"],
			pick: ["ai.decided", "draft.picked"],
			roles: ["draft.rolesAssigned"],
		});
	});

	it("N1: drafts with the personality and the level of the team's coach", () => {
		const pocket = { name: "A", personality: "pocket", rating: 45 } as const;
		const meta = { name: "A", personality: "meta", rating: 45 } as const;
		const weak = { name: "A", personality: "pocket", rating: 5 } as const;
		const of = (coach: typeof pocket | typeof meta | typeof weak) =>
			firstBan(withCoach(coach));
		expect(of(pocket)).toEqual(of(pocket));
		expect(of(pocket)).not.toEqual(of(meta));
		expect(of(pocket)).not.toEqual(of(weak));
	});

	it("N1: a team without a coach drafts as a balanced one at normal level", () => {
		const balanced = (rating: number) =>
			firstBan(withCoach({ name: "A", personality: "balanced", rating }));
		const none = firstBan(withCoach(null));
		expect(none).toEqual(balanced(30));
		expect(none).not.toEqual(balanced(5));
	});

	it("T9: quick advice without a coach still uses balanced normal", () => {
		const advice = (match: MatchContent) => {
			const series = userSeries({ match });
			draftUntil(series, (t) => t.team === USER && t.action === "ban");
			return series.advice();
		};
		const none = advice(withCoach(null));
		expect(none).not.toHaveProperty("assistant");
		expect(none.options).toHaveLength(3);
		expect(none).toEqual(
			advice(withCoach({ name: "A", personality: "balanced", rating: 30 })),
		);
	});

	it("a hard coach counts a main as 3 points in a pick, a normal one as 4 (#2256)", () => {
		/** What the mains among the options of the first pick get for it. */
		const mains = (rating: number) => {
			const coach = { name: "A", personality: "balanced", rating } as const;
			const series = userSeries({ match: withCoach(coach) });
			draftUntil(series, (t) => t.team === USER && t.action === "pick");
			const own = fictionalContent.players.filter((p) => p.team === USER);
			return series
				.advice()
				.options.filter(({ champion }) =>
					own.some((player) => player.mains.includes(champion)),
				)
				.map(({ components }) => points(components, "comfort"));
		};
		// 3 × 1.4 and 4 × 1.2: the weight of a hard coach and of the base.
		expect(new Set(mains(45))).toEqual(new Set([42_000]));
		expect(new Set(mains(30))).toEqual(new Set([48_000]));
	});

	// The screen says «No lo juega» of a pick without a comfort component.
	it("a pick has a comfort component exactly when its player knows the champion (#2256)", () => {
		const roster = new Map(
			fictionalContent.players
				.filter(({ team }) => team === USER)
				.map((player) => [player.role, player]),
		);
		const seen = new Set<boolean>();
		for (const personality of PERSONALITIES)
			for (const rating of [5, 30, 45]) {
				const coach = { name: "A", personality, rating };
				const series = userSeries({ match: withCoach(coach) });
				draftGame(series, (_, { turn, blue, red }) => {
					const { picks } = blue.team === USER ? blue : red;
					const own = picks.map(championOf);
					const { options } =
						turn?.action === "pick" ? series.advice() : { options: [] };
					for (const { champion, components } of options) {
						const [position, flex] = championOf(champion).positions;
						// With more than one position, the lane is the coach's reading;
						// with its only one taken, it has none.
						if (!position || flex || !canAssign(own, position.role)) continue;
						const player = roster.get(position.role);
						const known = [
							...(player?.mains ?? []),
							...(player?.secondary ?? []),
							...(player?.weak ?? []),
						].includes(champion);
						expect(points(components, "comfort") !== undefined).toBe(known);
						seen.add(known);
					}
					coachActs(series);
				});
			}
		expect(seen).toEqual(new Set([true, false]));
	});

	it("N2: without the coach, the user's turn stays the user's", () => {
		const series = userSeries();
		for (const action of ["side", "ban", "pick", "roles"]) {
			draftUntil(series, (t) => t.team === USER && t.action === action);
			const before = series.view();
			expect(series.attempt("draft.ai", {})).toEqual({
				ok: false,
				error: { code: "wrong-action", params: { expected: "human" } },
			});
			expect(series.view()).toEqual(before);
		}
	});

	it("N2: the user's coach does not play the rival's turn", () => {
		const series = userSeries();
		for (const action of ["side", "ban", "pick", "roles"]) {
			draftUntil(series, (t) => t.team !== USER && t.action === action);
			expect(series.attempt("draft.ai", { coach: true })).toEqual({
				ok: false,
				error: { code: "wrong-action", params: { expected: "ai" } },
			});
		}
	});

	it.each([
		["without AI", "absent"],
		["with two users", [null, null]],
	] as const)("N2: no coach takes a turn in a series %s", (_, ai) => {
		const series = userSeries({ ai });
		const refused = {
			ok: false,
			error: { code: "wrong-action", params: { expected: "ai" } },
		};
		expect(series.attempt("draft.ai", { coach: true })).toEqual(refused);
		for (const { team, choice } of sideChoices(series.state(), USER))
			series.send("side.choose", { team, choice });
		expect(series.attempt("draft.ai", { coach: true })).toEqual(refused);
	});

	it.each([
		["nobody to choose the side", { chooser: null }],
		["an unknown team to choose the side", { chooser: "nobody" }],
		["no draft in the draft", { phase: "draft", draft: null }],
	] as const)("N2: refuses a state with %s", (_, broken) => {
		const state = { ...userSeries().state(), ...broken };
		for (const options of [{}, { coach: true }] as const)
			expect(aiTurn(state, options)).toEqual({
				ok: false,
				error: { code: "wrong-action", params: { expected: "start" } },
			});
	});

	it("N2: a retry at the same position does not choose twice", () => {
		const series = userSeries();
		draftUntil(series, (t) => t.team === USER && t.action === "pick");
		const position = series.position();
		const first = series.attempt("draft.ai", { coach: true }, position);
		const after = series.view();
		expect(series.attempt("draft.ai", { coach: true }, position)).toEqual(
			first,
		);
		expect(series.view()).toEqual(after);
	});

	const byTheAi = (series: UserSeries) => void series.send("draft.ai");

	it.each([
		["bo5", 7],
		["bo3", 8],
		["bo1", 9],
	] as const)(
		"N3: handing over a whole %s plays the series the coaches play",
		(format, seed) => {
			const handed = playOut(userSeries({ format, seed }), coachActs);
			const coaches = userSeries({ format, seed, delegated: true });
			expect(played(handed)).toEqual(played(playOut(coaches, byTheAi)));
		},
	);

	it("N3: handing over gives the coaches' draft whatever the seed", async () => {
		await fc.assert(
			fc.property(fc.nat(2 ** 31), (seed) => {
				const handed = draftGame(userSeries({ seed }), coachActs);
				const coaches = userSeries({ seed, delegated: true });
				expect(played(handed)).toEqual(played(draftGame(coaches, byTheAi)));
			}),
			{ numRuns: 15 },
		);
	});

	it("N4: any mix of the user's turns and the coach's is a legal draft", async () => {
		await fc.assert(
			fc.property(
				fc.nat(2 ** 31),
				fc.constantFrom("hard", "soft", "off"),
				fc.array(fc.option(fc.nat(1000)), { minLength: 12, maxLength: 40 }),
				(seed, fearless, choices) => {
					const series = userSeries({ seed, fearless, format: "bo3" });
					let next = 0;
					playOut(series, (_, view) => {
						const choice = choices[next++ % choices.length];
						if (choice === null || choice === undefined) coachActs(series);
						else userActs(series, view, choice);
					});
					expectLegal(series.facts, fearless);
				},
			),
			{ numRuns: 5 },
		);
	});

	it("N4: the user and the coach can share two picks in a row", () => {
		for (const coachFirst of [true, false]) {
			const series = userSeries();
			draftUntil(series, ({ team, action }) => {
				if (team !== USER || action !== "pick") return false;
				const { first, blue, red } = series.view();
				const mine = blue.team === USER ? "blue" : "red";
				const picks = (mine === "blue" ? blue : red).picks.length;
				// The first pair of whoever picks first, or last.
				return picks === (first === mine ? 1 : 0);
			});
			for (const coach of [coachFirst, !coachFirst]) {
				expect(series.view().turn).toMatchObject({
					team: USER,
					action: "pick",
				});
				if (coach) coachActs(series);
				else userActs(series, series.view(), 3);
			}
			playOut(series, coachActs);
			expectLegal(series.facts, "hard");
		}
	});
});

/** A legal command of the user, drawn with `choice`. */
function userActs(series: UserSeries, view: DraftView, choice: number) {
	const { turn } = view;
	if (turn?.action === "side") {
		const option = turn.options[choice % turn.options.length];
		series.send("side.choose", { team: USER, choice: option });
	} else if (turn?.action === "roles") {
		const { picks } = view[turn.side];
		const at = (index: number) => picks[(index + choice) % picks.length];
		const roles = Object.fromEntries(ROLES.map((role, i) => [role, at(i)]));
		series.send("draft.roles", { team: USER, roles });
	} else {
		const free = view.availability.filter(({ status }) => status === "free");
		const { champion } = free[choice % free.length] as { champion: string };
		series.send(`draft.${turn?.action}`, { team: USER, champion });
	}
}

/** Each game has its ten picks, none repeated, banned or locked by fearless. */
function expectLegal(facts: readonly Fact[], fearless: string) {
	const used = new Map<string, Set<unknown>>();
	const lockOf = (team: unknown) => {
		const key = fearless === "hard" ? "both" : String(team);
		const lock = used.get(key) ?? new Set();
		used.set(key, lock);
		return lock;
	};
	const games = facts.filter(({ type }) => type === "game.finished");
	expect(facts.at(-1)?.type).toBe("series.finished");
	for (const { game } of games) {
		const of = (type: string) =>
			facts.filter((fact) => fact.type === type && fact.game === game);
		const picks = of("draft.picked");
		const bans = of("draft.banned").map(({ champion }) => champion);
		expect(new Set(picks.map(({ champion }) => champion)).size).toBe(10);
		for (const { team, champion } of picks) {
			expect(bans).not.toContain(champion);
			if (fearless !== "off") expect(lockOf(team).has(champion)).toBe(false);
		}
		for (const { team, champion } of picks) lockOf(team).add(champion);
	}
}
