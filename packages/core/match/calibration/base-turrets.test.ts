import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { rules } from "../../content/data";
import sieges from "../../content/real/pro-base.json";
import plays from "../../content/real/pro-plays.json";
import towers from "../../content/real/pro-towers.json";
import { lazy } from "../../test/lazy";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { LANES, other } from "../state";
import { scenario } from "./scenarios";

// How the outer and base turrets fall next to the pros' (`pro-base.json` and
// `pro-towers.json`, plan 45, #1848): how often an outer one falls to a team
// without the reach of a push (#2005) and an inner one to a team with the baron
// (#2027), how often an inhibitor follows a base
// one, how often one falls without that reach and the next inhibitor too. 600
// games of the real pool, with the sieges of the nexus and with the baron
// (`pro-base.json`, #1951), counted as `tools/data-pipeline` counts the pros'
// (`timeline-lane-towers.ts`, `timeline-base-sieges.ts` and `openBase` of
// `timelines.ts`).

const GAMES = 600;
const sides = ["blue", "red"] as const;
/** Deaths at most this many seconds apart are one fight (K20). */
const FIGHT_GAP = 15;
const AFTER_FIGHT = 60;
const CHAINED = 15;
const BARON_BUFF = 180;
/** Seconds after a baron in which its side is back at its base (#1951). */
const BARON_RESET = 30;
/** Two nexus towers at most this many seconds apart are one siege (#1951). */
const SIEGE = 60;
const FROM = 20 * 60;
const { closeWithUp } = rules.conversion;

const second = (e: MatchEvent, extra = 0) =>
	(e.minute - 1) * 60 + e.second + extra;

interface Death {
	readonly at: number;
	readonly side: Side;
	readonly back: number;
}

interface Game {
	readonly events: readonly MatchEvent[];
	readonly deaths: readonly Death[];
}

const games = lazy(() =>
	Array.from({ length: GAMES }, (_, seed): Game => {
		const { state, events } = playMatch(
			scenario(0, seed, "real"),
			MATCH_CONTESTS,
		);
		const blue = new Set(ROLES.map((r) => state.context.blue.players[r]));
		const deaths = events
			.flatMap((e) =>
				e.kills.map((k) => ({
					at: second(e, k.fightSecond ?? 0),
					side: blue.has(k.victim) ? ("blue" as const) : ("red" as const),
					back: k.respawnAt ?? 0,
				})),
			)
			.sort((a, b) => a.at - b.at);
		return { events, deaths };
	}),
);

/** The seconds of `side`'s events of `kind`, in `tier` and `lane` if given. */
const taken = (
	{ events }: Game,
	side: Side,
	kind: MatchEvent["kind"],
	tier?: number,
	lane?: string,
) =>
	events
		.filter(
			(e) =>
				e.side === side &&
				e.kind === kind &&
				(tier === undefined || (e.kind === "tower" && e.tier === tier)) &&
				(lane === undefined || e.zone === `lane-${lane}`),
		)
		.map((e) => second(e));

/** The seconds of the last deaths of the fights `side` won. */
function wonFights({ deaths }: Game, side: Side) {
	const fights: Death[][] = [];
	for (const death of deaths) {
		const fight = fights.at(-1);
		const last = fight?.at(-1);
		if (fight && last && death.at - last.at <= FIGHT_GAP) fight.push(death);
		else fights.push([death]);
	}
	return fights
		.filter((fight) => {
			const lost = fight.filter((death) => death.side === side).length;
			return 2 * lost < fight.length;
		})
		.map((fight) => fight.at(-1)?.at ?? 0);
}

/** `side`'s base turrets: after a fight it won or alone, and whether an inhibitor followed. */
function chainsOf(game: Game, side: Side) {
	const won = wonFights(game, side);
	const inhibitors = taken(game, side, "inhibitor");
	return taken(game, side, "tower", 3).map((at) => {
		const next = inhibitors.findIndex((i) => i >= at && i <= at + CHAINED);
		// Each inhibitor follows one turret only.
		if (next >= 0) inhibitors.splice(next, 1);
		const afterFight = won.some(
			(last) => last <= at && at <= last + AFTER_FIGHT,
		);
		return { afterFight, followed: next >= 0 };
	});
}

/** The players of `team` up at second `at`. */
const playersUp = ({ deaths }: Game, team: Side, at: number) =>
	5 - deaths.filter((d) => d.side === team && d.at <= at && at < d.back).length;

/** Whether `side` has the numbers at second `at`: few defenders up. */
function hasNumbers(game: Game, side: Side, at: number) {
	const defenders = playersUp(game, other(side), at);
	return (
		defenders <= closeWithUp ||
		(playersUp(game, side, at) - defenders >= 2 && defenders <= closeWithUp + 1)
	);
}

/** Whether `side` took a baron `from` seconds before second `at` or more, with its buff still up. */
const hasBaron = (game: Game, side: Side, at: number, from = 0) =>
	taken(game, side, "baron").some((b) => b + from <= at && at - b < BARON_BUFF);

/** Whether `side` has the reach of a push at second `at`: the numbers or the baron's buff. */
const hasReach = (game: Game, side: Side, at: number) =>
	hasNumbers(game, side, at) || hasBaron(game, side, at);

/** The seconds `side` had a base turret exposed without reach up to its first inhibitor, one per lane, and those that fell. */
function withoutReach(game: Game, side: Side) {
	const end = second(game.events.at(-1) as MatchEvent) - 1;
	const [first = end] = taken(game, side, "inhibitor");
	const exposed = LANES.map((lane) => ({
		from: taken(game, side, "tower", 2, lane)[0] ?? end,
		to: taken(game, side, "tower", 3, lane)[0] ?? end + 1,
	}));
	let falls = 0;
	let seconds = 0;
	for (let at = FROM; at <= first; at++) {
		const standing = exposed.filter(({ from, to }) => from < at && at <= to);
		if (standing.length === 0 || hasReach(game, side, at)) continue;
		seconds += standing.length;
		falls += standing.filter(({ to }) => to === at).length;
	}
	return { falls, seconds };
}

/** The seconds an outer tower stood before `side` without reach, from `from` to `to`, and those that fell to it. */
const outerWithoutReach =
	(from: number, to: number) => (game: Game, side: Side) => {
		const end = second(game.events.at(-1) as MatchEvent);
		const falls = LANES.map(
			(lane) => taken(game, side, "tower", 1, lane)[0] ?? end + 1,
		);
		const rate = { falls: 0, seconds: 0 };
		for (let at = from; at < to && at <= end; at++) {
			const standing = falls.filter((fall) => at <= fall);
			if (standing.length === 0 || hasReach(game, side, at - 1)) continue;
			rate.seconds += standing.length;
			rate.falls += standing.filter((fall) => fall === at).length;
		}
		return rate;
	};

/** The seconds `side` had the rival's base open, an inhibitor of it down, without reach, and the inhibitors it took in them. */
function openBase(game: Game, side: Side) {
	const inhibitors = taken(game, side, "inhibitor");
	const openWithoutReach = (at: number) =>
		inhibitors.some(
			(fell) => fell < at && at - fell < rules.inhibitorRespawn,
		) && !hasReach(game, side, at);
	const end = second(game.events.at(-1) as MatchEvent);
	const [first = end] = inhibitors;
	let seconds = 0;
	for (let at = first; at < end; at++) if (openWithoutReach(at)) seconds++;
	return { falls: inhibitors.filter(openWithoutReach).length, seconds };
}

/** Whether `side` has an inhibitor of its rival down at second `at`. */
const baseOpen = (game: Game, side: Side, at: number) =>
	taken(game, side, "inhibitor").some(
		(fell) => fell <= at && at - fell < rules.inhibitorRespawn,
	);

/**
 * The seconds `side` had the rival's base open against `defenders` up and
 * without the numbers, back from its base with the baron or without it, and
 * the sieges of the nexus it started in them (#1951): a nexus tower with none
 * in the 60 s before.
 */
const nexusSieges =
	(defenders: number, buffed: boolean) => (game: Game, side: Side) => {
		const towers = taken(game, side, "tower", 4);
		const starts = new Set(
			towers.filter((at, i) => i === 0 || at - (towers[i - 1] ?? 0) > SIEGE),
		);
		const end = second(game.events.at(-1) as MatchEvent);
		const [first = end] = taken(game, side, "inhibitor");
		let falls = 0;
		let seconds = 0;
		for (let at = first + 1; at <= end; at++) {
			if (!baseOpen(game, side, at - 1)) continue;
			if (playersUp(game, other(side), at - 1) !== defenders) continue;
			if (hasNumbers(game, side, at - 1)) continue;
			if (hasBaron(game, side, at, BARON_RESET) !== buffed) continue;
			seconds++;
			if (starts.has(at)) falls++;
		}
		return { falls, seconds };
	};

/** The seconds `side` had the baron, back from its base, with `open` lanes open against a rival not beaten in numbers, up to its first inhibitor, and that one if it fell in them (#1951). */
const baronSieges = (open: number) => (game: Game, side: Side) => {
	const end = second(game.events.at(-1) as MatchEvent);
	const [first = end + 1] = taken(game, side, "inhibitor");
	const inner = taken(game, side, "tower", 2);
	let falls = 0;
	let seconds = 0;
	for (let at = FROM; at <= first && at <= end; at++) {
		if (!hasBaron(game, side, at, BARON_RESET)) continue;
		if (inner.filter((fell) => fell < at).length !== open) continue;
		if (hasNumbers(game, side, at - 1)) continue;
		seconds++;
		if (at === first) falls++;
	}
	return { falls, seconds };
};

/** The seconds a tower of `tier` of the rival stood exposed before `side` with the baron, back from its base, from `from` to `to`, with the numbers or without them, and those that fell (#2027). */
const buffedTowers =
	(tier: 1 | 2, from: number, to: number, numbers: boolean) =>
	(game: Game, side: Side) => {
		const end = second(game.events.at(-1) as MatchEvent);
		const fall = (level: number, lane: string) =>
			level === 0 ? 0 : (taken(game, side, "tower", level, lane)[0] ?? end + 1);
		const towers = LANES.map((lane) => ({
			exposed: fall(tier - 1, lane),
			fell: fall(tier, lane),
		}));
		const rate = { falls: 0, seconds: 0 };
		for (let at = from; at < to && at <= end; at++) {
			if (!hasBaron(game, side, at, BARON_RESET)) continue;
			if (hasNumbers(game, side, at - 1) !== numbers) continue;
			const standing = towers.filter((t) => t.exposed < at && at <= t.fell);
			rate.seconds += standing.length;
			rate.falls += standing.filter(({ fell }) => fell === at).length;
		}
		return rate;
	};

type Rate = { readonly falls: number; readonly seconds: number };

/** Expects `mine` and `pros` to fall as often per second, 4 standard errors of two Poisson counts at most. */
function expectSameRate(mine: Rate, pros: Rate) {
	const rate = ({ falls, seconds }: Rate) => (falls * 60_000) / seconds;
	const variance = ({ falls, seconds }: Rate) =>
		(falls * 60_000 ** 2) / seconds ** 2;
	expect(
		(rate(mine) - rate(pros)) ** 2,
		`${rate(mine)} against ${rate(pros)} per 1,000 minutes`,
	).toBeLessThanOrEqual(16 * (variance(mine) + variance(pros)));
}

/** The falls and seconds of every game and side, added up. */
const total = (count: (game: Game, side: Side) => Rate) =>
	games()
		.flatMap((game) => sides.map((side) => count(game, side)))
		.reduce((sum, { falls, seconds }) => ({
			falls: sum.falls + falls,
			seconds: sum.seconds + seconds,
		}));

describe("the base turrets next to the pros' (plan 45, #1848)", () => {
	it.each([
		["after a won fight", "afterFight"],
		["with none won in the 60 s before", "alone"],
	] as const)(
		"an inhibitor follows one within 15 s as often, %s",
		(_, part) => {
			const chains = games()
				.flatMap((game) => sides.flatMap((side) => chainsOf(game, side)))
				.filter(({ afterFight }) => afterFight === (part === "afterFight"));
			const [followed = 0, total = 0] = towers.baseTurretChain[part];
			const pro = followed / total;
			const mine = chains.filter((c) => c.followed).length / chains.length;
			expect(chains.length).toBeGreaterThan(100);
			const variance = pro * (1 - pro) * (1 / chains.length + 1 / total);
			expect((mine - pro) ** 2, `${mine} against ${pro}`).toBeLessThanOrEqual(
				16 * variance,
			);
		},
		600_000,
	);

	it("one falls to a team without the reach of a push as often", () => {
		const [falls = 0, seconds = 0] = [0, 1].map((i) =>
			sieges.baseWithoutReach.turrets.reduce((sum, n) => sum + (n[i] ?? 0), 0),
		);
		expectSameRate(total(withoutReach), { falls, seconds });
	}, 600_000);

	it("with the base open, the next inhibitor falls to a team without the reach of a push as often", () => {
		const { inhibitors, seconds } = plays.openBase;
		expectSameRate(total(openBase), { falls: inhibitors, seconds });
	}, 600_000);

	it.each([
		["15:00 to 20:00", 15, 20],
		["20:00 to 25:00", 20, 25],
		["25:00 on", 25, 99],
	])(
		"an outer one falls to a team without the reach of a push as often, from %s (#2005)",
		(_, from, to) => {
			const span = [15, 20, 25].indexOf(from);
			const [falls = 0, seconds = 0] = sieges.outerWithoutReach[span] ?? [];
			expectSameRate(total(outerWithoutReach(from * 60, to * 60)), {
				falls,
				seconds,
			});
		},
		600_000,
	);

	it("with the baron and defenders up, an outer one falls as often (#2027)", () => {
		const [falls = 0, seconds = 0] = sieges.baronTowers.outer;
		expectSameRate(total(buffedTowers(1, FROM, 99 * 60, false)), {
			falls,
			seconds,
		});
	}, 600_000);

	it.each([
		["defenders up", "even", 20, 25],
		["defenders up", "even", 25, 30],
		["defenders up", "even", 30, 99],
		["the numbers", "numbers", 20, 25],
		["the numbers", "numbers", 25, 30],
		["the numbers", "numbers", 30, 99],
	] as const)(
		"with the baron and %s (%s), an inner one falls as often from %i:00 to %i:00 (#2027)",
		(_, part, from, to) => {
			const span = [20, 25, 30].indexOf(from);
			const [falls = 0, seconds = 0] =
				sieges.baronTowers.innerBySpan[part][span] ?? [];
			expectSameRate(
				total(buffedTowers(2, from * 60, to * 60, part === "numbers")),
				{ falls, seconds },
			);
		},
		600_000,
	);

	it.each([1, 2, 3])(
		"with the baron and defenders up, the first inhibitor falls as often with %i lanes open (#1951)",
		(open) => {
			const [falls = 0, seconds = 0] = sieges.baronSieges.even[open - 1] ?? [];
			expectSameRate(total(baronSieges(open)), { falls, seconds });
		},
		600_000,
	);

	// The user's rule (23-12): against five defenders without the baron, very
	// rarely, at the pros' rate of four in 100 minutes of open base.
	it.each([
		["without the baron", "alone", 3],
		["without the baron", "alone", 4],
		["without the baron", "alone", 5],
		["with the baron", "buffed", 3],
		["with the baron", "buffed", 4],
		["with the baron", "buffed", 5],
	] as const)(
		"with the base open and %s (%s), a siege of the nexus starts as often against %i defenders (#1951)",
		(_, buff, defenders) => {
			const [falls = 0, seconds = 0] =
				sieges.nexusSieges.starts[buff][defenders - 3] ?? [];
			const mine = total(nexusSieges(defenders, buff === "buffed"));
			expectSameRate(mine, { falls, seconds });
		},
		600_000,
	);
});
