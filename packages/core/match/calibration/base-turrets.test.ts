import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { rules } from "../../content/data";
import towers from "../../content/real/pro-towers.json";
import { lazy } from "../../test/lazy";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { LANES, other } from "../state";
import { scenario } from "./scenarios";

// How the base turrets fall next to the pros' (`pro-towers.json`, plan 45,
// #1848): how often an inhibitor follows one, and how often one falls to a
// team without the reach of a push. 600 games of the real pool, counted as
// `tools/data-pipeline/timeline-lane-towers.ts` counts the pros'.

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
		taken(game, side, "baron").some((b) => b <= at && at - b <= BARON_BUFF)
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
	let turrets = 0;
	let seconds = 0;
	for (let at = FROM; at <= first; at++) {
		const standing = exposed.filter(({ from, to }) => from < at && at <= to);
		if (standing.length === 0 || hasReach(game, side, at)) continue;
		seconds += standing.length;
		turrets += standing.filter(({ to }) => to === at).length;
	}
	return { turrets, seconds };
}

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
		const found = games().flatMap((game) =>
			sides.map((side) => withoutReach(game, side)),
		);
		const turrets = found.reduce((sum, f) => sum + f.turrets, 0);
		const seconds = found.reduce((sum, f) => sum + f.seconds, 0);
		const pros = towers.baseWithoutReach;
		// Per 1,000 minutes exposed, each count a Poisson one.
		const mine = (turrets * 60_000) / seconds;
		const pro = (pros.turrets * 60_000) / pros.seconds;
		const variance =
			(turrets * 60_000 ** 2) / seconds ** 2 +
			(pros.turrets * 60_000 ** 2) / pros.seconds ** 2;
		expect((mine - pro) ** 2, `${mine} against ${pro}`).toBeLessThanOrEqual(
			16 * variance,
		);
	}, 600_000);
});
