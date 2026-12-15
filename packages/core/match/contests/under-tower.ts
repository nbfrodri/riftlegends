import { ROLES } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { idiv } from "../../math/int";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import { towerWeight } from "../attribution/champion-weights";
import { LANES, type Lane } from "../map-state";
import { gameSecond } from "../player-state";
import { type MatchState, other } from "../state";
import { type Contest, type ContestEvent, roll } from "./contest";
import { MID_GAME } from "./edge";

// Kills under a tower of plan 45, E4 (#1398). The simulation's kills have no
// place, so a gank, lane, hunt or fight is marked as played under the
// loser's outer or inner tower at the pros' share for its kind of play (user,
// 11-12): its loser's deaths are dive kills and the winner's, divers' deaths
// (K68). The mark only adds `tier` and draws from a stream of its own, so the
// game is the same without it (V2).

type Kind = keyof typeof plays.dives.under;

const ONE = 10_000;

/** The outer and inner towers make a dive; past them, no lane has one. */
const INNER = 2;

/** Chance, per 10,000, that a play of `kind` was under the loser's tower. */
function share(kind: Kind) {
	const [dives = 0, kills = 0] = plays.dives.under[kind];
	return kills > 0 ? idiv(dives * 10_000, kills) : 0;
}

const SHARES: Readonly<Record<Kind, number>> = {
	gank: share("gank"),
	lane: share("lane"),
	earlyFight: share("earlyFight"),
	hunt: share("hunt"),
	fight: share("fight"),
};

/** The pros' kind of play of an event, if it can be under a tower. */
function kindOf(event: ContestEvent, at: number): Kind | undefined {
	switch (event.kind) {
		case "gank":
		case "lane":
			return event.kind;
		case "kill":
			return "hunt";
		case "fight":
			return at < MID_GAME * 60 ? "earlyFight" : "fight";
		default:
			return undefined;
	}
}

/** The lanes of an event's place: its own, or all of them off the lanes. */
const lanesOf = (zone: string): readonly Lane[] =>
	zone.startsWith("lane-") ? [zone.slice("lane-".length) as Lane] : LANES;

/**
 * The tier of the loser's outermost tower standing in the event's lanes at
 * its second, if it is the outer or the inner one: a tower that falls later
 * in the minute still stands (#1548).
 */
function towerTier(state: MatchState, event: ContestEvent) {
	const { towerSeconds } = state[other(event.side)];
	const at = gameSecond(state.minute, event.second);
	const fallen = lanesOf(event.zone).reduce((least, lane) => {
		const down = towerSeconds[lane].filter((fell) => fell <= at).length;
		return down < least ? down : least;
	}, INNER);
	return fallen < INNER ? ((fallen + 1) as 1 | 2) : undefined;
}

/**
 * Weight, per 10,000, of `event`'s kills being under the loser's tower: the
 * tower weight of the loser's dead by their champions' mobility (#1548). A
 * gank weighs none: its victim already weighs by mobility in the gank, and
 * the pros' gank deaths under the tower keep that ratio (user, 15-12).
 */
function mobilityOf(state: MatchState, event: ContestEvent, kind: Kind) {
	if (kind === "gank") return ONE;
	const loser = other(event.side);
	const { players } = state.context[loser];
	const dead = ROLES.filter((role) =>
		event.kills.some((k) => k.victim === players[role]),
	);
	return towerWeight(state, loser, dead);
}

/** `event`, marked under the loser's tower when the draw says so. */
function marked(state: MatchState, event: ContestEvent, rng: Rng) {
	const kind = kindOf(event, gameSecond(state.minute, event.second));
	const tier = towerTier(state, event);
	if (!kind || !tier || event.kills.length === 0) return event;
	const chance = idiv(SHARES[kind] * mobilityOf(state, event, kind), ONE);
	return roll(rng, chance) ? { ...event, tier } : event;
}

/**
 * `contest`, with its kills marked under a tower at the pros' shares, from
 * the stream `(seed, matchUnderTower, game, minute, contest)`.
 */
export const markUnderTower = (contest: Contest): Contest => ({
	...contest,
	resolve(state, rng, second) {
		const { seed, game } = state.context;
		const mark = createRng(
			deriveSeed(seed, SCOPES.matchUnderTower, game, state.minute, contest.id),
		);
		return contest
			.resolve(state, rng, second)
			.map((event) => marked(state, event, mark));
	},
});
