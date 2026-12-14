import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { pick, shuffle, weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import { attribute } from "../attribution/attribute";
import { meleeWeighted } from "../attribution/champion-weights";
import { aliveRoles, gameSecond, timeDeaths } from "../player-state";
import { applyEvents, type MatchState, other } from "../state";
import type { Contest, ContestEvent } from "./contest";
import { edge, outcome } from "./edge";
import { kill } from "./lane";

// The trades of the ganks (#1535). In the pros, 45 % of the gank kills fall
// in a moment with more deaths: the jungler finds a second kill, the other
// side answers, or both. After a gank with a kill, the moment's score comes
// from the pros' gank moments (`pro-plays.json`, `gankTrades`), and what it
// adds to the gank's kill are fights right after, each death where the pros'
// fall: its lane, a pit (the river's too, the map has none) or either jungle,
// on the gank's half of the map. The gank's own
// event never changes (K65, #1227). The pros' moments with a roam kill (a mid
// or support away from his lane) are the roams' (E6, user 14-12): those
// counts leave them out, a gank with a roamer brings no trade and no roamer
// joins one. Each trade draws from its own stream, so nothing else moves.

/** The pros' gaps between the deaths of one moment, 1 s to 15 s (`deathGaps`). */
const GAPS = plays.deathGaps.slice(1, 16);
const LAST_SECOND = 59;
const { score, victims, gankers, zones } = plays.gankTrades;
/**
 * Where a trade's death falls, from the victim's side, per the pros' counts:
 * the gank's lane, a pit (with the river's deaths), the victim's jungle or
 * the enemy's.
 */
const PLACES = (() => {
	const [lane = 0, river = 0, pit = 0, own = 0, enemy = 0] = zones;
	return [lane, river + pit, own, enemy];
})();
/** Each cell of the pros' score: the ganked side's deaths and the gankers'. */
const CELLS = score.flatMap((row, index) =>
	row.map((count, traded) => ({ lost: index + 1, traded, count })),
);

/** Whether `role` is away from its lane in `zone`, as a roamer (K70). */
function away(role: Role, zone: string) {
	if (role === "mid") return zone === "lane-top" || zone === "lane-bot";
	return role === "support" && (zone === "lane-top" || zone === "lane-mid");
}

/** Whether a kill of `events` is a roam kill: a roam, or a roamer in it. */
function roamed(state: MatchState, events: readonly ContestEvent[]) {
	const roleOf = (id: string) =>
		ROLES.find((role) =>
			(["blue", "red"] as const).some(
				(side) => state.context[side].players[role] === id,
			),
		);
	return events.some(
		(e) =>
			e.kind === "roam" ||
			e.kills.some((k) =>
				[k.killer, ...k.assists].some((id) => {
					const role = roleOf(id);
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

/**
 * Who of `side` dies, among the `up`, by the pros' roles in gank moments and
 * whether its support is melee (#1548).
 */
function victimOf(
	state: MatchState,
	rng: Rng,
	side: Side,
	winner: Side,
	up: readonly Role[],
) {
	const table = side === winner ? gankers : victims;
	if (up.length === 0) return undefined;
	return up[
		weighted(
			rng,
			meleeWeighted(
				state,
				side,
				up,
				up.map((role) => table[ROLES.indexOf(role)] ?? 0),
			),
		)
	];
}

type Kill = ContestEvent["kills"][number];
type Zone = ContestEvent["zone"];
type Half = "top" | "bot";

/** The zone of a death of `side` at place `place` of `PLACES`, on `half`. */
function zoneAt(place: number, lane: Zone, side: Side, half: Half): Zone {
	if (place === 0) return lane;
	if (place === 1) return half === "top" ? "baron-pit" : "dragon-pit";
	return `jungle-${place === 2 ? side : other(side)}-${half}`;
}

/** The fights after `gank`, after every event of its contest. */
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
	const half: Half =
		gank.zone === "lane-top"
			? "top"
			: gank.zone === "lane-bot"
				? "bot"
				: pick(rng, ["top", "bot"] as const);
	const after = played(state, events);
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
		const victim = victimOf(state, rng, side, winner, up(side));
		const killers = up(other(side)).filter((role) => !away(role, gank.zone));
		if (!victim || killers.length === 0) continue;
		const { killer, assists } = attribute(
			after,
			other(side),
			{ kind: "skirmish" },
			{ contest: CONTEST_IDS.gankTrade, event: 0, kill: kills.length },
			killers,
		);
		const done = kill(state, other(side), killer, victim, assists);
		fell.add(done.victim);
		const zone = zoneAt(weighted(rng, PLACES), gank.zone, side, half);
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
	const { kill: killGold, assist } = state.context.rules.economy;
	const bag = killGold + assist;
	return {
		kind: "fight",
		side,
		zone,
		second: start,
		kills: group.map(({ kill: k }) => ({
			...k,
			fightSecond: (k.fightSecond ?? 0) - start,
		})),
		gold: {
			blue: (winner === "blue" ? ganked : answered) * bag,
			red: (winner === "red" ? ganked : answered) * bag,
		},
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
