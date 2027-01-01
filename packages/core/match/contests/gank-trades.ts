import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { pick, shuffle, weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import { attribute } from "../attribution/attribute";
import { killGold } from "../bounty";
import { withKills } from "../events";
import { aliveRoles, gameSecond, timeDeaths } from "../player-state";
import { applyEvents, type MatchState, other } from "../state";
import type { Contest, ContestEvent } from "./contest";
import { edge, outcome } from "./edge";
import {
	away,
	CELLS,
	type Half,
	HOME,
	halfOf,
	joins,
	PLACES,
	victimOf,
	zoneAt,
} from "./gank-trade-tables";
import { kill } from "./lane";

// The trades of the ganks (#1535). In the pros, 45 % of the gank kills fall
// in a moment with more deaths: the jungler finds a second kill, the other
// side answers, or both. After a gank with a kill, the moment's score and who
// else dies, by the gank's lane and first victim, come from the pros' gank
// moments (`pro-ganks.json`). Each death falls where the pros' do (a lane, a
// pit or either jungle) on the gank's side of the map or, for a laner of
// another lane, on his own (user, 14-12). The gank's event never changes
// (K65, #1227). Moments with a roam kill are the roams' (E6): they count for
// nothing here, and no roamer joins a trade. Each trade has its own stream.

/** The pros' gaps between the deaths of one moment, 1 s to 15 s (`deathGaps`). */
const GAPS = plays.deathGaps.slice(1, 16);
const LAST_SECOND = 59;
const HALVES: readonly Half[] = ["top", "bot"];
/** The role of player `id`, if he plays. */
function roleIn(state: MatchState, id: string): Role | undefined {
	const slot = state.context.slots.get(id);
	return slot === undefined ? undefined : ROLES[slot.index];
}

/** Whether a kill of `events` is a roam kill: a roam, or a roamer in it. */
function roamed(state: MatchState, events: readonly ContestEvent[]) {
	return events.some(
		(e) =>
			e.kind === "roam" ||
			e.kills.some((k) =>
				[k.killer, ...k.assists].some((id) => {
					const role = roleIn(state, id);
					return role !== undefined && away(role, e.zone);
				}),
			),
	);
}

/**
 * The state once `events` are played: their victims down and the ultimates
 * and spells they spent on cooldown, so the next fight cannot spend them
 * again (review of #1557).
 */
function played(state: MatchState, events: readonly ContestEvent[]) {
	return events.reduce(
		(current, event) =>
			applyEvents(current, [
				timeDeaths(current, {
					game: current.context.game,
					minute: current.minute,
					...event,
				}),
			]),
		state,
	);
}

/** Which side dies at each place of the trade, in a drawn order. */
function order(rng: Rng, winner: Side, lost: number, traded: number) {
	return shuffle(rng, [
		...Array.from({ length: lost }, () => other(winner)),
		...Array.from({ length: traded }, () => winner),
	]);
}

type Kill = ContestEvent["kills"][number];
type Zone = ContestEvent["zone"];

/** The fights after `gank`, after every event of its contest. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function tradeAfter(
	state: MatchState,
	gank: ContestEvent,
	events: readonly ContestEvent[],
): ContestEvent[] {
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(seed, SCOPES.match, game, state.minute, CONTEST_IDS.gankTrade),
	);
	const cell =
		CELLS[
			weighted(
				rng,
				CELLS.map(({ count }) => count),
			)
		];
	const winner = gank.side;
	const sides = order(rng, winner, (cell?.lost ?? 1) - 1, cell?.traded ?? 0);
	if (sides.length === 0) return [];
	// The gank's half of the map; mid's, either.
	const half = halfOf(
		gank.zone,
		gank.zone === "lane-mid" ? pick(rng, HALVES) : "top",
	);
	// The kills of the moment count for who takes its next one (#1927).
	let after = withKills(
		played(state, events),
		events.flatMap((e) => e.kills.map((k) => k.killer)),
	);
	const first = roleIn(state, gank.kills[0]?.victim ?? "") ?? "top";
	const last = events.reduce(
		(latest, e) =>
			e.kills.reduce((at, k) => {
				const second = e.second + (k.fightSecond ?? 0);
				return second > at ? second : at;
			}, latest),
		gank.second,
	);
	const kills: { kill: Kill; zone: Zone; side: Side }[] = [];
	// The moment's victims are back in their base, even if up again.
	const fell = new Set(events.flatMap((e) => e.kills.map((k) => k.victim)));
	let second = last;
	for (const side of sides) {
		// Each death a second or more after the last one, within the minute:
		// past its end the moment goes on unseen (review of #1557).
		const gap = weighted(rng, GAPS) + 1;
		if (second >= LAST_SECOND) break;
		second = second + gap < LAST_SECOND ? second + gap : LAST_SECOND;
		const at = gameSecond(state.minute, second);
		const up = (s: Side) =>
			aliveRoles(after, s, at).filter(
				(role) => !fell.has(state.context[s].players[role]),
			);
		const victim = victimOf(
			state,
			rng,
			side,
			winner,
			{ lane: gank.zone, first },
			up(side),
		);
		if (!victim) continue;
		// A laner of another lane falls in his own lane, on its side of the
		// map (user, 14-12); the rest, in the gank's.
		const home = HOME[victim];
		const lane = home !== undefined && home !== gank.zone ? home : gank.zone;
		const zone = zoneAt(weighted(rng, PLACES), lane, side, halfOf(lane, half));
		const killers = up(other(side)).filter((role) => joins(role, zone, lane));
		if (killers.length === 0) continue;
		const { killer, assists } = attribute(
			after,
			other(side),
			{ kind: "skirmish" },
			{ contest: CONTEST_IDS.gankTrade, event: 0, kill: kills.length },
			killers,
		);
		const done = kill(state, other(side), killer, victim, assists);
		after = withKills(after, [done.killer]);
		fell.add(done.victim);
		kills.push({ kill: { ...done, fightSecond: second }, zone, side });
	}
	// Deaths in a row in one zone are one fight.
	const groups: (typeof kills)[] = [];
	for (const k of kills) {
		const group = groups.at(-1);
		if (group?.[0]?.zone === k.zone) group.push(k);
		else groups.push([k]);
	}
	// Each fight sees the deaths and the spent ultimates and spells of the
	// ones before it (review of #1557).
	const fights: ContestEvent[] = [];
	let current = after;
	for (const group of groups) {
		const fight = fightOf(current, winner, group);
		fights.push(fight);
		current = played(current, [fight]);
	}
	return fights;
}

/** One fight of a trade: deaths in a row in one zone. */
function fightOf(
	state: MatchState,
	winner: Side,
	group: readonly { kill: Kill; zone: Zone; side: Side }[],
): ContestEvent {
	const zone = group[0]?.zone ?? "lane-mid";
	const start = group[0]?.kill.fightSecond ?? 0;
	const ganked = group.filter((k) => k.side !== winner).length;
	const answered = group.length - ganked;
	// The side that took more of the fight's kills wins it; the gankers, if even.
	const side = ganked >= answered ? winner : other(winner);
	const { economy } = state.context.rules;
	const goldOf = (own: Side) =>
		killGold(
			group.filter((k) => k.side !== own).map(({ kill: k }) => k),
			economy,
		);
	return {
		kind: "fight",
		side,
		zone,
		second: start,
		kills: group.map(({ kill: k }) => ({
			...k,
			fightSecond: (k.fightSecond ?? 0) - start,
		})),
		gold: { blue: goldOf("blue"), red: goldOf("red") },
		...outcome(
			edge(
				state,
				"fight",
				{},
				undefined,
				gameSecond(state.minute, start),
				zone,
			),
			side,
		),
	};
}

/**
 * `contest` (the gank), with the pros' moment around each of its kills
 * before 14:00: fights right after it, when the draw says so.
 */
export const withGankTrades = (contest: Contest): Contest => ({
	...contest,
	resolve(state, rng, second) {
		const events = contest.resolve(state, rng, second);
		const gank = events.find((e) => e.kind === "gank" && e.kills.length > 0);
		if (!gank || state.minute > 14 || roamed(state, events)) return events;
		return [...events, ...tradeAfter(state, gank, events)];
	},
});
