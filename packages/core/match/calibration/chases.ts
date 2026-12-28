import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-barons.json";
import timelines from "../../content/real/timelines.json";
import { min } from "../../math";
import { FIGHT_GAP } from "../conversion-window";
import { gameSecond, killSecond } from "../player-state";
import { JUNGLE_SMALL_UNTIL } from "../presence";
import { type MatchState, other } from "../state";

// The deaths of a game as the pro digest counts them (`timeline-chases.ts`,
// `timeline-barons.ts`): the chases that kill two or more (K26, #1983), the
// won fights a baron follows (K35, #1982, #2005) and the fights with both teams full
// (`timeline-full-teams.ts`; K10, #1898).

const LATE = 14 * 60;
/** Seconds after a won fight in which its winner takes the baron. */
const CONVERTED = 60;

interface Death {
	readonly at: number;
	readonly back: number;
	readonly side: Side;
	readonly zone: string;
}

/** Runs of deaths 15 s apart at most, in order. */
function fightsOf(state: MatchState, events: readonly MatchEvent[]) {
	const deaths: Death[] = events
		.flatMap((e) =>
			e.kills.map((k) => ({
				at: killSecond(e, k),
				back: k.respawnAt ?? 0,
				side: state.context.slots.get(k.victim)?.side as Side,
				zone: e.zone,
			})),
		)
		.sort((a, b) => a.at - b.at);
	const fights: Death[][] = [];
	for (const death of deaths) {
		const last = fights.at(-1)?.at(-1);
		if (last && death.at - last.at <= FIGHT_GAP) fights.at(-1)?.push(death);
		else fights.push([death]);
	}
	/** How many of `side` are up at `second`. */
	const up = (side: Side, second: number) =>
		ROLES.length -
		deaths.filter((d) => d.side === side && d.at <= second && second < d.back)
			.length;
	return { fights, up };
}

/** The side that lost fewer, if one did. */
function winnerOf(fight: readonly Death[]): Side | null {
	const blue = fight.filter(({ side }) => side === "blue").length;
	const red = fight.length - blue;
	if (blue === red) return null;
	return blue < red ? "blue" : "red";
}

/** The fights from 14:00 their winner starts two or more up with two or more rivals left. */
export function chasesOf(state: MatchState, events: readonly MatchEvent[]) {
	const { fights, up } = fightsOf(state, events);
	return fights.flatMap((fight) => {
		const start = (fight[0] as Death).at;
		const winner = winnerOf(fight);
		if (!winner || start < LATE) return [];
		const left = up(other(winner), start - 1);
		const lead = up(winner, start - 1) - left;
		if (lead < 2 || left < 2) return [];
		const kills = fight.filter(({ side }) => side !== winner).length;
		return [
			{ lead: lead === 2 ? ("two" as const) : ("three" as const), kills },
		];
	});
}

/**
 * The fights of two or more deaths from 14:00, of either team, that start
 * with the ten players up, but for those in the jungle before 20:00.
 */
export function fullTeamsOf(state: MatchState, events: readonly MatchEvent[]) {
	const { fights, up } = fightsOf(state, events);
	return fights.filter((fight) => {
		const { at, zone } = fight[0] as Death;
		return (
			fight.length >= 2 &&
			at >= LATE &&
			up("blue", at - 1) + up("red", at - 1) === 2 * ROLES.length &&
			!(zone.startsWith("jungle-") && at < JUNGLE_SMALL_UNTIL)
		);
	}).length;
}

/**
 * The fights won with the baron up, in order, and whether their winner took it
 * within 60 s, each baron once: `baron` for the last of the ones its side won,
 * and `chosen` for the choice it belongs to, if it was that side's, as in
 * `choices.ts` and `timeline-baron-takes.ts` (#2073).
 */
function fightsWithBaron(state: MatchState, events: readonly MatchEvent[]) {
	const { first, respawn } = state.context.rules.objectives.baron;
	const barons = events
		.filter((e) => e.kind === "baron")
		.map((e) => ({ at: gameSecond(e.minute, e.second), side: e.side }));
	const before = (second: number) =>
		barons.filter(({ at }) => at <= second).at(-1);
	const isUp = (second: number) => {
		const last = before(second);
		return second >= (last ? last.at + respawn : first);
	};
	const { fights, up } = fightsOf(state, events);
	const won = fights.flatMap((fight) => {
		const winner = winnerOf(fight);
		if (!winner) return [];
		const last = (fight.at(-1) as Death).at;
		return [
			{
				last,
				winner,
				lone: fight.length === 1,
				lead: up(winner, last) - up(other(winner), last),
				up: isUp(last),
				first: !before(last),
				baron: false,
				chosen: false,
			},
		];
	});
	const holds = (fight: { last: number }, second: number) =>
		fight.last < second && second <= fight.last + CONVERTED;
	const left = won.filter((fight) => fight.up && fight.lead > 0);
	const teams = left.filter(({ lone }) => !lone);
	const choices = left.filter(
		({ lone, last }) => !lone || !teams.some((team) => holds(team, last)),
	);
	for (const { at, side } of barons) {
		const recent = won.filter((f) => f.last <= at && at <= f.last + CONVERTED);
		const own = recent.filter(({ winner }) => winner === side).at(-1);
		if (own) own.baron = true;
		const last = choices.filter((choice) => holds(choice, at)).at(-1);
		if (last?.winner === side) last.chosen = true;
	}
	return won.filter((fight) => fight.up);
}

/** The fights won with the baron up, and whether a baron followed. */
export const wonWithBaron = (
	state: MatchState,
	events: readonly MatchEvent[],
) => fightsWithBaron(state, events).map(({ lone, baron }) => ({ lone, baron }));

/**
 * The team fights that leave their winner the choice of the baron (#2005): with
 * more players up at the last death and the rival's base shut, but for the ones
 * that end the game in 60 s without it, as `timeline-baron-takes.ts`.
 */
export function baronChoicesOf(
	state: MatchState,
	events: readonly MatchEvent[],
) {
	const { inhibitorRespawn } = state.context.rules;
	const at = (e: MatchEvent) => gameSecond(e.minute, e.second);
	const inhibitors = events.filter((e) => e.kind === "inhibitor");
	const nexus = events.find((e) => e.kind === "nexus");
	return fightsWithBaron(state, events).flatMap(
		({ lone, lead, last, winner, first, chosen }) => {
			const open = inhibitors.some(
				(e) =>
					e.side === winner && at(e) <= last && last < at(e) + inhibitorRespawn,
			);
			const ended = nexus?.side === winner && at(nexus) <= last + CONVERTED;
			if (lone || lead <= 0 || open || (ended && !chosen)) return [];
			return [{ first, lead: min(lead, 3), baron: chosen }];
		},
	);
}

/** A share of the sample beside the pros', and the variance of their difference. */
export interface Beside {
	readonly mine: number;
	readonly pro: number;
	readonly variance: number;
}

function beside(hits: number, all: number, proHits: number, proAll: number) {
	const mine = hits / all;
	const pro = proHits / proAll;
	return {
		mine,
		pro,
		variance: (mine * (1 - mine)) / all + (pro * (1 - pro)) / proAll,
	};
}

/** The chases with `lead` that kill two or more, beside the pros'. */
export function chasesBeside(
	chases: readonly ReturnType<typeof chasesOf>[number][],
	lead: "two" | "three",
): Beside {
	const own = chases.filter((chase) => chase.lead === lead);
	const pro = timelines.bands.k26.chases[lead];
	const more = own.filter(({ kills }) => kills >= 2).length;
	return beside(more, own.length, pro.more, pro.fights);
}

/** The won fights a baron follows, beside the pros': the lone kills, or the rest. */
export function baronsBeside(
	won: readonly ReturnType<typeof wonWithBaron>[number][],
	which: "lone" | "more",
): Beside {
	const own = won.filter(({ lone }) => lone === (which === "lone"));
	const pro = timelines.bands.k35.baron.won[which];
	const taken = own.filter(({ baron }) => baron).length;
	return beside(taken, own.length, pro.barons, pro.fights);
}

/** The team fights with `lead` more players up whose winner takes the baron, the first of the game or a later one, beside the pros'. */
export function baronChoicesBeside(
	choices: readonly ReturnType<typeof baronChoicesOf>[number][],
	order: "first" | "later",
	lead: 1 | 2 | 3,
): Beside {
	const own = choices.filter(
		(fight) => fight.lead === lead && fight.first === (order === "first"),
	);
	const cells = order === "first" ? pros.fights.first : [pros.fights.later];
	const pro = (i: number) =>
		cells.reduce((sum, cell) => sum + (cell[lead - 1]?.[i] ?? 0), 0);
	const taken = own.filter(({ baron }) => baron).length;
	return beside(taken, own.length, pro(0), pro(1));
}
