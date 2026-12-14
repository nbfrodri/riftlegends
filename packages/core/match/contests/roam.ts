import type { Role, Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { idiv, max } from "../../math/int";
import { weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import { attribute } from "../attribution/attribute";
import { roamVictim } from "../attribution/victim";
import type { MatchCause } from "../cause-keys";
import { CHAMPION_KINDS, type ChampionKind } from "../champion-kind";
import { ROAM_AWAY } from "../dead-passive";
import { LANES, type Lane } from "../map-state";
import {
	aliveRoles,
	gameSecond,
	markDeaths,
	timeDeaths,
} from "../player-state";
import { ROAMERS } from "../roamers";
import { type MatchState, other } from "../state";
import { type Contest, type ContestEvent, roll } from "./contest";
import { type Edge, edge, outcome } from "./edge";
import { kill } from "./lane";

// Roams of plan 45, E6 (#1400; user, 13-12). When a side kills in a lane
// before 14:00, its mid (into top or bot) or its support (into top or mid)
// may come and finish a second enemy within 15 s (D3): the roam events stand
// for the pros' roam plays without the jungler; with him, the roamer joins
// the gank (D2, `attribute.ts`). Only plays with a kill are events, and with
// no enemy left there is no roam. The roamer's own lane farms less that
// minute (`dead-passive.ts`). Each roam draws from its own stream, keyed by
// the contest of the kill it follows, so nothing else moves (V2).

/**
 * The roamer's own lane: with its priority lost he roams less (V16). What he
 * stops farming while away is his own passive income (`dead-passive.ts`).
 */
const HOME: Readonly<Partial<Record<Role, Lane>>> = {
	mid: "mid",
	support: "bot",
};
/** The last minute with roams: 13:00 to 14:00. */
const LAST_MINUTE = 14;
/** The pros' gaps between the deaths of one moment, 1 s to 15 s (`deathGaps`). */
const GAPS = plays.deathGaps.slice(0, 15);
/**
 * Scale, per 10,000, of the pros' chance of a roam after a kill in each lane
 * (`plays / situations` of `pro-plays.json`, `roams`). The simulation has its
 * own kills in the lanes and the roamer can lose the play, so this sets the
 * real pool to the pros' 0.38 roam plays a game, measured over seeds 0–999
 * (not one seed). A balance constant; to the rules with #1347.
 */
const ROAM_SCALE = 8700;
/**
 * The middle of the real starting mids' and supports' roaming and lane
 * pressure (72 and 72; 73 for the supports): a roamer there roams at the
 * pros' rate (V19).
 */
const CENTRE = 72;
/** What each point of the roamer's roaming or lane pressure adds to the rate, per 10,000 of it. */
const PER_POINT = 50;
/**
 * Share, per 10,000, of the rate left to a roamer whose side lost the
 * priority of his own lane: he roams less, never never (V16).
 */
const WITHOUT_PRIORITY = 5000;
/** Points of the edge per point above 50 of the roamer's roaming and pressure and of the defenders' anticipation, as in the hunts. */
const POINTS_PER_POINT = 1500;

const { situations, plays: roamPlays, roamers, kinds: roamKinds } = plays.roams;

/** The pros' chance, per 10,000, of a roam play after a kill in `lane`. */
function proChance(lane: Lane) {
	const i = LANES.indexOf(lane);
	const asked = situations[i] ?? 0;
	return asked > 0 ? idiv((roamPlays[i] ?? 0) * ROAM_SCALE, asked) : 0;
}

/**
 * How often a roamer of `kind` roams against his role, per 100: the pros'
 * rate of each champion kind (`pro-plays.json`, `roams.kinds`; user,
 * 13-12). A champion without a kind keeps the role's rate.
 */
function kindRate(roamer: Role, kind: ChampionKind | null) {
	if (kind === null || (roamer !== "mid" && roamer !== "support")) return 100;
	return roamKinds[roamer][CHAMPION_KINDS.indexOf(kind)] ?? 100;
}

/**
 * The chance, per 10,000, that `side`'s `roamer` comes to a kill of his side
 * in `lane`: the pros', moved by his roaming and lane pressure, and lower
 * when his side lost the priority of his own lane (V16, V19), and by his
 * champion's kind.
 */
export function roamChance(
	state: MatchState,
	side: Side,
	lane: Lane,
	roamer: Role,
) {
	const { roaming, lanePressure } = state.context[side];
	const drive =
		(roaming[roamer] - CENTRE) * PER_POINT +
		(lanePressure[roamer] - CENTRE) * PER_POINT;
	const home = HOME[roamer];
	const lost = home !== undefined && state.priority[home] === other(side);
	const scale = idiv(
		(10_000 + drive) * (lost ? WITHOUT_PRIORITY : 10_000),
		10_000,
	);
	const kind = kindRate(roamer, state.context[side].kinds[roamer]);
	const chance = idiv(
		proChance(lane) * kind * (scale > 1 ? scale : 1),
		100 * 10_000,
	);
	return chance > 10_000 ? 10_000 : chance < 1 ? 1 : chance;
}

const points = (value: number) => (value - 50) * POINTS_PER_POINT;

/**
 * Who wins a roam, for blue: the skirmish of the lane's players and the
 * junglers (the `jungle` contest, roaming and anticipation of the profiles),
 * with the roamer's roaming and lane pressure for `side` and the defenders'
 * anticipation for the other, and the numbers the first kill left.
 */
export function roamOdds(
	state: MatchState,
	side: Side,
	roamer: Role,
	at: number,
): Edge {
	const own = state.context[side];
	const theirs = state.context[other(side)].anticipation;
	const anticipation = idiv(
		ROLES.reduce((sum, role) => sum + theirs[role], 0),
		ROLES.length,
	);
	const extra: Partial<Record<Side, readonly MatchCause[]>> = {
		[side]: [
			{ key: "roaming", points: points(own.roaming[roamer]) },
			{ key: "lanePressure", points: points(own.lanePressure[roamer]) },
		],
		[other(side)]: [{ key: "anticipation", points: points(anticipation) }],
	};
	return edge(state, "jungle", extra, undefined, at);
}

/** The second of the game of the last kill of `side` in `event`. */
function lastKill(state: MatchState, event: ContestEvent, side: Side) {
	const ours = Object.values(state.context[side].players);
	return event.kills.reduce(
		(last, k) =>
			ours.includes(k.killer)
				? max(last, event.second + (k.fightSecond ?? 0))
				: last,
		-1,
	);
}

/** The state once `event`'s kills are down, to find who is left. */
function afterKills(state: MatchState, event: ContestEvent): MatchState {
	const timed = timeDeaths(state, {
		game: state.context.game,
		minute: state.minute,
		...event,
	});
	const players = markDeaths(state, timed);
	return {
		...state,
		blue: { ...state.blue, players: players.blue },
		red: { ...state.red, players: players.red },
	};
}

/** The roam after `event`, a play of contest `source`, if one comes. */
function roamAfter(
	state: MatchState,
	event: ContestEvent,
	rng: Rng,
	source: number,
): ContestEvent | undefined {
	const lane = LANES.find((each) => event.zone === `lane-${each}`);
	const side = event.side;
	const killed = lane === undefined ? -1 : lastKill(state, event, side);
	if (lane === undefined || killed < 0) return undefined;
	const after = afterKills(state, event);
	const taking = new Set(
		event.kills.flatMap((k) => [k.killer, k.victim, ...k.assists]),
	);
	const second = (() => {
		const gap = weighted(rng, GAPS) + 1;
		return killed + gap < 60 ? killed + gap : 59;
	})();
	const at = gameSecond(state.minute, second);
	// Up, out of every kill and gone from his own lane since he left it, so
	// his time away is never also time down, in a play or farming (#1539).
	const left = max(gameSecond(state.minute, 0), at - ROAM_AWAY);
	const free = ROAMERS[lane].filter((role) => {
		const player = after[side].players[role];
		const home = HOME[role];
		return (
			!taking.has(state.context[side].players[role]) &&
			player.respawnAt <= left &&
			player.busyUntil <= left &&
			(home === undefined || state.laneSeen[home] <= left)
		);
	});
	const roamer =
		free.length < 2
			? free[0]
			: free[
					weighted(
						rng,
						free.map((role) => roamers[role === "mid" ? 0 : 1] ?? 0),
					)
				];
	if (!roamer || !roll(rng, roamChance(state, side, lane, roamer)))
		return undefined;
	const result = roamOdds(after, side, roamer, at);
	if (!roll(rng, side === "blue" ? result.blue : 10_000 - result.blue))
		return undefined;
	const slot = { contest: CONTEST_IDS.roam, event: source, kill: 0 };
	// The first kill's victims are back in their base, even if up again.
	const enemies = aliveRoles(after, other(side), at).filter(
		(role) => !taking.has(state.context[other(side)].players[role]),
	);
	const victim = roamVictim(after, lane, slot, enemies);
	if (victim === undefined) return undefined;
	const { killer, assists } = attribute(
		after,
		side,
		{ kind: "roam", lane, roamer },
		slot,
		aliveRoles(after, side, at),
	);
	const { kill: killGold, assist } = state.context.rules.economy;
	return {
		kind: "roam",
		side,
		zone: event.zone,
		second,
		kills: [kill(state, side, killer, victim, assists)],
		gold: { blue: 0, red: 0, [side]: killGold + assist },
		roamer,
		...outcome(result, side),
	};
}

/**
 * `contest`, with a roam after each of its kills in a lane before 14:00 when
 * the draw says so, from the stream `(seed, match, game, minute, roam,
 * contest)`.
 */
export const withRoams = (contest: Contest): Contest => ({
	...contest,
	resolve(state, rng, second) {
		const events = contest.resolve(state, rng, second);
		if (state.minute > LAST_MINUTE) return events;
		const { seed, game } = state.context;
		const roams = createRng(
			deriveSeed(
				seed,
				SCOPES.match,
				game,
				state.minute,
				CONTEST_IDS.roam,
				contest.id,
			),
		);
		return events.flatMap((event): ContestEvent[] => {
			const roam = roamAfter(state, event, roams, contest.id);
			return roam ? [event, roam] : [event];
		});
	},
});
