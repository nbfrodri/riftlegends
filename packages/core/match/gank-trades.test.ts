import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import ganks from "../content/real/pro-ganks.json";
import plays from "../content/real/pro-plays.json";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { meleeWeighted } from "./attribution/champion-weights";
import type { Contest, ContestEvent } from "./contests/contest";
import { phaseShape } from "./contests/fight-rate";
import { withGankTrades } from "./contests/gank-trades";
import { kill, laneContests } from "./contests/lane";
import { matchSetup } from "./fixtures/setup";
import { matchContests, playMatch } from "./loop";
import { gameSecond } from "./player-state";
import { TODAY, VARIABLE } from "./schedule";
import { createMatch, type MatchState } from "./state";

// The trades of the ganks (#1535): a gank kill brings the pros' moment
// around it (`pro-ganks.json`, `gankTrades`): a second kill, the other side
// answering, or both, as a fight in the lane right after. The gank's own
// event does not change (K65, #1227). The early fights leave those moments
// to the ganks.

const SEEDS = 4000;

/** Minute 8 of seed 5, with `change` on top. */
const early = (change: Partial<MatchState> = {}): MatchState => ({
	...createMatch(matchSetup({ seed: 5 })),
	minute: 8,
	...change,
});

function gankContest(): Contest {
	const gank = laneContests(VARIABLE).find((c) => c.id === CONTEST_IDS.gank);
	if (!gank) throw new Error("No gank contest");
	return gank;
}

/** The gank's events at `second` (20) of minute 8, on seeds 0 to `SEEDS - 1`. */
function play(
	contest: Contest,
	state = early(),
	second = 20,
): ContestEvent[][] {
	return Array.from({ length: SEEDS }, (_, seed) =>
		contest.resolve(
			{ ...state, context: { ...state.context, seed } },
			createRng(deriveSeed(seed, SCOPES.match, 1, 8, CONTEST_IDS.gank)),
			second,
		),
	);
}

const plain = play(gankContest());
const traded = play(withGankTrades(gankContest()));

/** Side of each player of the fixture. */
const sides = (() => {
	const state = early();
	return new Map<string, Side>(
		(["blue", "red"] as const).flatMap((side) =>
			ROLES.map((role) => [state.context[side].players[role], side] as const),
		),
	);
})();

/** Role of each player of the fixture. */
const roles = (() => {
	const state = early();
	return new Map<string, Role>(
		(["blue", "red"] as const).flatMap((side) =>
			ROLES.map((role) => [state.context[side].players[role], role] as const),
		),
	);
})();

/**
 * Whether a kill in `zone` is a roam kill as the pros count it (K70): its
 * killer's mid away in top or bot, or support away in top or mid, as killer
 * or assistant.
 */
function roamKill(zone: string, k: ContestEvent["kills"][number]) {
	const away = (role: Role) =>
		role === "mid"
			? zone === "lane-top" || zone === "lane-bot"
			: role === "support" && (zone === "lane-top" || zone === "lane-mid");
	return [k.killer, ...k.assists].some((id) => away(roles.get(id) as Role));
}

/**
 * The ganks with a kill whose moment has no roam kill and whose first death
 * is not a jungler, like the pros' gank kills: those a trade can follow.
 */
const tradable = (events: readonly ContestEvent[]) =>
	events[0] !== undefined &&
	events[0].kills.length > 0 &&
	roles.get(events[0].kills[0]?.victim ?? "") !== "jungle" &&
	!events[0].kills.some((k) => roamKill(events[0]?.zone ?? "", k));

/** The half of the map of a zone: top (top lane, baron's pit) or bot; none for mid. */
function halfOf(zone: string) {
	if (zone === "lane-top" || zone === "baron-pit" || zone.endsWith("-top"))
		return "top";
	if (zone === "lane-bot" || zone === "dragon-pit" || zone.endsWith("-bot"))
		return "bot";
	return undefined;
}

/** The lane a role plays; none for the jungler. */
const homeOf = (role: Role) =>
	role === "jungle"
		? undefined
		: role === "support" || role === "bot"
			? "bot"
			: role;

/**
 * The lane where a trade death of `victim` falls, if in a lane: a laner of
 * another lane than the gank's, his own (user, 14-12); anyone else, the
 * gank's.
 */
function laneOf(gank: string, victim: string) {
	const home = homeOf(roles.get(victim) as Role);
	return home === undefined ? gank : `lane-${home}`;
}

describe("a gank's moment (#1535)", () => {
	it("the gank's own event is the same; the trade only adds a fight after it", () => {
		expect(
			traded.map((events) => events.filter((e) => e.kind === "gank")),
		).toEqual(plain);
		for (const events of traded)
			for (const e of events.filter((e) => e.kind !== "gank"))
				expect(e.kind).toBe("fight");
	});

	it("a trade follows only a gank with a kill, in its half of the map, from its kill on and within the minute", () => {
		for (const events of traded) {
			const [gank, ...trade] = events;
			if (trade.length === 0) continue;
			expect(gank?.kills.length).toBe(1);
			for (const e of trade) {
				expect(e.kind).toBe("fight");
				for (const k of e.kills) {
					// The victim's lane's half: the gank's, or his own off it.
					const half = halfOf(laneOf(gank?.zone ?? "", k.victim));
					if (half) expect(halfOf(e.zone) ?? half, e.zone).toBe(half);
				}
				expect(e.second).toBeGreaterThan(gank?.second ?? 60);
				for (const k of e.kills)
					expect(e.second + (k.fightSecond ?? 0)).toBeLessThan(60);
			}
		}
	});

	it("each death of a trade falls where the pros' do: its lane, a pit (the river too, the map has none) or either jungle", () => {
		const places = [0, 0, 0, 0];
		for (const events of traded) {
			const trade = events.slice(1);
			for (const e of trade)
				for (const k of e.kills) {
					const own = `jungle-${sides.get(k.victim)}-`;
					const place = e.zone.startsWith("lane-")
						? 0
						: e.zone.endsWith("-pit")
							? 1
							: e.zone.startsWith(own)
								? 2
								: 3;
					places[place] = (places[place] ?? 0) + 1;
				}
		}
		const [lane = 0, river = 0, pit = 0, ownJungle = 0, enemy = 0] =
			ganks.gankTrades.zones;
		const pro = [lane, river + pit, ownJungle, enemy];
		const proAll = pro.reduce((a, b) => a + b, 0);
		const all = places.reduce((a, b) => a + b, 0);
		expect(all).toBeGreaterThan(SEEDS / 10);
		pro.forEach((count, i) => {
			const share = count / proAll;
			const mine = (places[i] ?? 0) / all;
			// Within four standard errors of the sample.
			expect(
				(mine - share) ** 2,
				`place ${i}: ${mine} against ${share}`,
			).toBeLessThan((16 * share * (1 - share)) / all);
		});
	});

	it("no ultimate or spell is spent twice in a gank's moment (review of #1557)", () => {
		let spent = 0;
		for (const events of traded) {
			const seen = new Set<string>();
			for (const e of events)
				for (const side of ["blue", "red"] as const)
					for (const { role, resource } of e.spent?.[side] ?? []) {
						const key = `${side} ${role} ${resource}`;
						expect(seen.has(key), key).toBe(false);
						seen.add(key);
						spent++;
					}
		}
		expect(spent).toBeGreaterThan(SEEDS / 10);
	});

	it("the fights of a trade never share a second, nor the gank's: each draws its own conversion (review of #1557)", () => {
		// Late in the minute, where the trade runs out of seconds.
		for (const events of play(withGankTrades(gankContest()), early(), 50)) {
			const seconds = events.map((e) => e.second);
			expect(new Set(seconds).size, seconds.join(" ")).toBe(seconds.length);
		}
	});

	it("nobody dies twice, and nobody kills or assists after falling", () => {
		for (const events of traded) {
			const fell = new Map<string, number>();
			for (const e of events)
				for (const k of e.kills) {
					const second = e.second + (k.fightSecond ?? 0);
					expect(fell.has(k.victim)).toBe(false);
					for (const id of [k.killer, ...k.assists])
						expect(fell.has(id), `${id} after falling`).toBe(false);
					expect(sides.get(k.killer)).not.toBe(sides.get(k.victim));
					fell.set(k.victim, second);
				}
		}
	});

	it("a gank whose kill is a roam kill brings no trade: the pros' moments with a roamer are the roams' (user, 14-12)", () => {
		const roamed = traded.filter(
			(events) => events[0]?.kills.length && !tradable(events),
		);
		expect(roamed.length).toBeGreaterThan(0);
		for (const events of roamed) expect(events).toHaveLength(1);
	});

	it("a gank whose first death is a jungler brings no trade: the pros' tables never have one (user, 14-12)", () => {
		const state = early();
		const template = plain.flat().find((e) => e.kills.length > 0);
		if (!template) throw new Error("No gank with a kill");
		const onJungler: ContestEvent = {
			...template,
			side: "blue",
			zone: "lane-bot",
			kills: [kill(state, "blue", "jungle", "jungle", ["bot"])],
		};
		const always = withGankTrades({
			...gankContest(),
			resolve: () => [onJungler],
		});
		for (let seed = 0; seed < SEEDS; seed++)
			expect(
				always.resolve(
					{ ...state, context: { ...state.context, seed } },
					createRng(seed),
					20,
				),
			).toEqual([onJungler]);
	});

	it("a gank followed by a roam brings no trade", () => {
		const gank = gankContest();
		const withRoam: Contest = {
			...gank,
			resolve(state, rng, second) {
				const events = gank.resolve(state, rng, second);
				const [first] = events;
				return first?.kills.length
					? [...events, { ...first, kind: "roam" } as ContestEvent]
					: events;
			},
		};
		for (const events of play(withGankTrades(withRoam)))
			expect(events.some((e) => e.kind === "fight")).toBe(false);
	});

	it("nobody kills or assists in a trade as a mid or support away from his lane", () => {
		let kills = 0;
		for (const events of traded)
			for (const e of events.slice(1))
				for (const k of e.kills) {
					kills++;
					expect(roamKill(e.zone, k), e.zone).toBe(false);
				}
		expect(kills).toBeGreaterThan(SEEDS / 10);
	});

	it("nobody dies in a trade in another lane than his own, nor in the gank's as a mid or support away from his (user, 14-12)", () => {
		let deaths = 0;
		let home = 0;
		for (const events of traded) {
			const gank = events[0]?.zone ?? "";
			for (const e of events.slice(1))
				for (const k of e.kills) {
					if (!e.zone.startsWith("lane-")) continue;
					deaths++;
					const lane = laneOf(gank, k.victim);
					if (lane !== gank) home++;
					expect(e.zone, roles.get(k.victim)).toBe(lane);
					const victim = { ...k, killer: k.victim, assists: [] };
					expect(roamKill(e.zone, victim), e.zone).toBe(false);
				}
		}
		expect(deaths).toBeGreaterThan(SEEDS / 10);
		expect(home).toBeGreaterThan(0);
	});

	it("in a lane, only its own laners and the junglers kill or assist in a trade (user, 14-12)", () => {
		let kills = 0;
		for (const events of traded)
			for (const e of events.slice(1)) {
				if (!e.zone.startsWith("lane-")) continue;
				for (const k of e.kills)
					for (const id of [k.killer, ...k.assists]) {
						kills++;
						const role = roles.get(id) as Role;
						const home = homeOf(role);
						expect(
							home === undefined || `lane-${home}` === e.zone,
							`${role} in ${e.zone}`,
						).toBe(true);
					}
			}
		expect(kills).toBeGreaterThan(SEEDS / 10);
	});

	it("after a bot gank on the ADC, the ganked side's next death follows the pros' row of that first victim, not the lane's (user, 14-12)", () => {
		const state = early();
		const template = plain.flat().find((e) => e.kills.length > 0);
		if (!template) throw new Error("No gank with a kill");
		const onAdc: ContestEvent = {
			...template,
			side: "blue",
			zone: "lane-bot",
			kills: [kill(state, "blue", "jungle", "bot", ["bot"])],
		};
		const always = withGankTrades({ ...gankContest(), resolve: () => [onAdc] });
		// The ganked side's first death of each trade: the one drawn from the
		// whole row (the next ones are drawn without the fallen).
		const next = ROLES.map(() => 0);
		for (let seed = 0; seed < 2 * SEEDS; seed++) {
			const [, ...trade] = always.resolve(
				{ ...state, context: { ...state.context, seed } },
				createRng(seed),
				20,
			);
			const k = trade
				.flatMap((e) => e.kills)
				.find((k) => sides.get(k.victim) === "red");
			const i = ROLES.indexOf(roles.get(k?.victim ?? "") as Role);
			if (k) next[i] = (next[i] ?? 0) + 1;
		}
		const support = ROLES.indexOf("support");
		// Each role's count weighs by its champion's range, as every draw of
		// who dies: a melee support more, a ranged one less (#1548).
		const shareOf = (row: readonly number[]) => {
			const weights = meleeWeighted(state, "red", ROLES, row);
			return (weights[support] ?? 0) / weights.reduce((a, b) => a + b, 0);
		};
		const all = next.reduce((a, b) => a + b, 0);
		const mine = (next[support] ?? 0) / all;
		const byFirst = ganks.gankTrades.victims[2] ?? [];
		const adc = shareOf(byFirst[ROLES.indexOf("bot")] ?? []);
		// The lane's total, without the ADC, who fell in the gank.
		const lane = shareOf(
			ROLES.map((role, i) =>
				role === "bot"
					? 0
					: byFirst.reduce((sum, row) => sum + (row[i] ?? 0), 0),
			),
		);
		const room = (p: number) => (16 * p * (1 - p)) / all;
		expect(all).toBeGreaterThan(SEEDS / 10);
		// Within four standard errors of the ADC's row, and out of the lane's.
		expect((mine - adc) ** 2, `${mine} against ${adc}`).toBeLessThan(room(adc));
		expect(
			(mine - lane) ** 2,
			`${mine} against the lane's ${lane}`,
		).toBeGreaterThan(room(lane));
	});

	it("as many gank moments have more deaths as with the pros' moments without a roam kill, with full teams up", () => {
		const [[lone = 0] = []] = ganks.gankTrades.score;
		const moments = ganks.gankTrades.score.flat().reduce((a, b) => a + b, 0);
		const pro = 1 - lone / moments;
		const killed = traded.filter(tradable);
		const more = killed.filter((events) => events.length > 1).length;
		const mine = more / killed.length;
		expect(killed.length).toBeGreaterThan(SEEDS / 4);
		// Within four standard errors of the sample.
		const variance = (pro * (1 - pro)) / killed.length;
		expect((mine - pro) ** 2, `${mine} against ${pro}`).toBeLessThan(
			16 * variance,
		);
	});

	it("the deaths of each side follow the pros' roles in those moments, by the gank's lane and its first victim's role (user, 14-12)", () => {
		const lanes = ["lane-top", "lane-mid", "lane-bot"];
		const counts = lanes.map(() =>
			ROLES.map(() => ({
				victims: ROLES.map(() => 0),
				gankers: ROLES.map(() => 0),
			})),
		);
		for (const [gank, ...trade] of traded) {
			const first = roles.get(gank?.kills[0]?.victim ?? "") as Role;
			const cell =
				counts[lanes.indexOf(gank?.zone ?? "")]?.[ROLES.indexOf(first)];
			// The pros' gank kills never take a jungler (K65): their tables
			// count only those moments.
			if (!gank || !cell || first === "jungle") continue;
			for (const k of trade.flatMap((e) => e.kills)) {
				const table = sides.get(k.victim) === gank.side ? "gankers" : "victims";
				const i = ROLES.indexOf(roles.get(k.victim) as Role);
				cell[table][i] = (cell[table][i] ?? 0) + 1;
			}
		}
		let checked = 0;
		counts.forEach((byFirst, lane) => {
			byFirst.forEach((cell, first) => {
				for (const table of ["victims", "gankers"] as const) {
					const pro = ganks.gankTrades[table][lane]?.[first] ?? [];
					const proAll = pro.reduce((a, b) => a + b, 0);
					const all = cell[table].reduce((a, b) => a + b, 0);
					if (all < 100) continue;
					checked++;
					ROLES.forEach((role, i) => {
						const share = (pro[i] ?? 0) / proAll;
						const mine = (cell[table][i] ?? 0) / all;
						// Within four standard errors of the sample.
						expect(
							(mine - share) ** 2,
							`${lanes[lane]} after ${ROLES[first]} ${table} ${role}: ${mine} against ${share}`,
						).toBeLessThanOrEqual((16 * share * (1 - share)) / all);
					});
				}
			});
		});
		expect(checked).toBeGreaterThanOrEqual(2);
	});

	it("with nobody else of either side up, there is no trade", () => {
		const state = early();
		const down = (side: Side): MatchState["red"] => ({
			...state[side],
			players: Object.fromEntries(
				ROLES.map((role) => [
					role,
					role === "jungle" || role === "top"
						? state[side].players[role]
						: { ...state[side].players[role], diedAt: 0, respawnAt: 5000 },
				]),
			) as MatchState["red"]["players"],
		});
		const alone = early({ blue: down("blue"), red: down("red") });
		for (const events of play(withGankTrades(gankContest()), alone)) {
			const killed = new Set(events[0]?.kills.map((k) => k.victim));
			for (const e of events.slice(1))
				for (const k of e.kills) expect(killed.has(k.victim)).toBe(false);
		}
	});
});

describe("the calendar and the stream of the trades (#1535)", () => {
	it("draws from stream 56, only with the calendar's trades", () => {
		expect(CONTEST_IDS.gankTrade).toBe(56);
		expect(VARIABLE.gankTrades).toBe(true);
		expect(TODAY.gankTrades).toBe(false);
		const off = playMatch(
			matchSetup({ seed: 3 }),
			matchContests({ ...VARIABLE, gankTrades: false }),
		);
		const on = playMatch(matchSetup({ seed: 3 }), matchContests(VARIABLE));
		const gankKills = (events: typeof on.events) =>
			events.filter((e) => e.kind === "gank" && gameSecond(e.minute, 0) < 600);
		expect(gankKills(on.events).length).toBeGreaterThan(0);
		expect(gankKills(off.events)[0]).toEqual(gankKills(on.events)[0]);
	});
});

describe("the early fights leave the gank moments to the ganks (#1535)", () => {
	it("before 14:00, the fights come at the pros' rate of the skirmishes off the lanes without a gank kill", () => {
		const early = plays.earlyTrades.flat().reduce((a, b) => a + b, 0);
		const [[, , earlySeconds = 1] = [], [mid = 0, , midSeconds = 1] = []] =
			plays.fightRate;
		const expected = early / earlySeconds / (mid / midSeconds);
		const measured = phaseShape(300) / phaseShape(900);
		expect((measured - expected) ** 2).toBeLessThan(0.002 ** 2);
	});
});
