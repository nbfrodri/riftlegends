import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { shuffle, weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import { attribute } from "../attribution/attribute";
import {
	aliveRoles,
	gameSecond,
	markDeaths,
	timeDeaths,
} from "../player-state";
import { type MatchState, other } from "../state";
import type { Contest, ContestEvent } from "./contest";
import { edge, outcome } from "./edge";
import { kill } from "./lane";

// The trades of the ganks (#1535). In the pros, 45 % of the gank kills fall
// in a moment with more deaths: the jungler finds a second kill, the other
// side answers, or both. After a gank with a kill, the moment's score comes
// from the pros' gank moments (`pro-plays.json`, `gankTrades`), and what it
// adds to the gank's kill is a fight in that lane right after. The gank's own
// event never changes (K65, #1227). The pros' moments with a roam kill (a mid
// or support away from his lane) are the roams' (E6, user 14-12): those
// counts leave them out, a gank with a roamer brings no trade and no roamer
// joins one. Each trade draws from its own stream, so nothing else moves.

/** The pros' gaps between the deaths of one moment, 1 s to 15 s (`deathGaps`). */
const GAPS = plays.deathGaps.slice(1, 16);
const LAST_SECOND = 59;
const { score, victims, gankers } = plays.gankTrades;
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

/** The state once `events`' kills are down, to find who is left. */
function afterKills(state: MatchState, events: readonly ContestEvent[]) {
	let current = state;
	for (const event of events) {
		const timed = timeDeaths(current, {
			game: current.context.game,
			minute: current.minute,
			...event,
		});
		const players = markDeaths(current, timed);
		current = {
			...current,
			blue: { ...current.blue, players: players.blue },
			red: { ...current.red, players: players.red },
		};
	}
	return current;
}

/** Which side dies at each place of the trade, in a drawn order. */
function order(rng: Rng, winner: Side, lost: number, traded: number) {
	return shuffle(rng, [
		...Array.from({ length: lost }, () => other(winner)),
		...Array.from({ length: traded }, () => winner),
	]);
}

/** Who of `side` dies, among the `up`, by the pros' roles in gank moments. */
function victimOf(rng: Rng, side: Side, winner: Side, up: readonly Role[]) {
	const table = side === winner ? gankers : victims;
	if (up.length === 0) return undefined;
	return up[
		weighted(
			rng,
			up.map((role) => table[ROLES.indexOf(role)] ?? 0),
		)
	];
}

/** The fight that follows `gank`, after every event of its contest. */
function tradeAfter(
	state: MatchState,
	gank: ContestEvent,
	events: readonly ContestEvent[],
): ContestEvent | undefined {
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
	if (sides.length === 0) return undefined;
	const after = afterKills(state, events);
	const last = events.reduce(
		(latest, e) =>
			e.kills.reduce((at, k) => {
				const second = e.second + (k.fightSecond ?? 0);
				return second > at ? second : at;
			}, latest),
		gank.second,
	);
	const kills: ContestEvent["kills"] = [];
	// The moment's victims are back in their base, even if up again.
	const fell = new Set(events.flatMap((e) => e.kills.map((k) => k.victim)));
	let second = last;
	for (const side of sides) {
		const gap = weighted(rng, GAPS) + 1;
		second = second + gap < LAST_SECOND ? second + gap : LAST_SECOND;
		const at = gameSecond(state.minute, second);
		const up = (s: Side) =>
			aliveRoles(after, s, at).filter(
				(role) => !fell.has(state.context[s].players[role]),
			);
		const victim = victimOf(rng, side, winner, up(side));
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
		kills.push({ ...done, fightSecond: second });
	}
	const [first] = kills;
	if (!first) return undefined;
	const start = first.fightSecond ?? 0;
	const loser = other(winner);
	const ganked = kills.filter((k) => isOf(state, loser, k.victim)).length;
	const answered = kills.length - ganked;
	// The side that took more of the trade's kills wins it; the gankers, if even.
	const side = ganked >= answered ? winner : loser;
	const { kill: killGold, assist } = state.context.rules.economy;
	const bag = killGold + assist;
	return {
		kind: "fight",
		side,
		zone: gank.zone,
		second: start,
		kills: kills.map((k) => ({
			...k,
			fightSecond: (k.fightSecond ?? 0) - start,
		})),
		gold: {
			blue: (winner === "blue" ? ganked : answered) * bag,
			red: (winner === "red" ? ganked : answered) * bag,
		},
		...outcome(
			edge(
				after,
				"fight",
				{},
				undefined,
				gameSecond(state.minute, start),
				gank.zone,
			),
			side,
		),
	};
}

/** Whether `player` plays for `side`. */
const isOf = (state: MatchState, side: Side, player: string) =>
	Object.values(state.context[side].players).includes(player);

/**
 * `contest` (the gank), with the pros' moment around each of its kills
 * before 14:00: a fight in its lane right after it, when the draw says so.
 */
export const withGankTrades = (contest: Contest): Contest => ({
	...contest,
	resolve(state, rng, second) {
		const events = contest.resolve(state, rng, second);
		const gank = events.find((e) => e.kind === "gank" && e.kills.length > 0);
		if (!gank || state.minute > 14 || roamed(state, events)) return events;
		const trade = tradeAfter(state, gank, events);
		return trade ? [...events, trade] : events;
	},
});
