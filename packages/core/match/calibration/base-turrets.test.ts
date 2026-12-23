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

// How the base turrets fall next to the pros' (`pro-towers.json`, plan 45,
// #1848): how often an inhibitor follows one, how often one falls to a team
// without the reach of a push and how often the next inhibitor does. 600
// games of the real pool, counted as `tools/data-pipeline` counts the pros'
// (`timeline-lane-towers.ts` and `openBase` of `timelines.ts`).

const GAMES = 600;
const sides = ["blue", "red"] as const;
/** Deaths at most this many seconds apart are one fight (K20). */
const FIGHT_GAP = 15;
const AFTER_FIGHT = 60;
const CHAINED = 15;
const BARON_BUFF = 180;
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

/** Whether `side` has the reach of a push at second `at`: few defenders up or the baron's buff. */
function hasReach(game: Game, side: Side, at: number) {
	const up = (team: Side) =>
		5 -
		game.deaths.filter((d) => d.side === team && d.at <= at && at < d.back)
			.length;
	const defenders = up(other(side));
	return (
		defenders <= closeWithUp ||
		(up(side) - defenders >= 2 && defenders <= closeWithUp + 1) ||
		taken(game, side, "baron").some((b) => b <= at && at - b < BARON_BUFF)
	);
}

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
});
