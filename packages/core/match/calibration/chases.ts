import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";
import { FIGHT_GAP } from "../conversion-window";
import { gameSecond, killSecond } from "../player-state";
import { type MatchState, other } from "../state";

// The deaths of a game as the pro digest counts them (`timeline-chases.ts`,
// `timeline-barons.ts`): the chases that kill two or more (K26, #1983), the
// won fights a baron follows (K35, #1982) and the fights with both teams full
// (`timeline-full-teams.ts`; K10, #1898).

const LATE = 14 * 60;
/** A fight in the jungle before 20:00 is small (`smallFight`). */
const JUNGLE_SMALL_UNTIL = 20 * 60;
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

/** The fights won with the baron up, and whether their winner took it within 60 s: each baron once. */
export function wonWithBaron(state: MatchState, events: readonly MatchEvent[]) {
	const { first, respawn } = state.context.rules.objectives.baron;
	const barons = events
		.filter((e) => e.kind === "baron")
		.map((e) => ({ at: gameSecond(e.minute, e.second), side: e.side }));
	const isUp = (second: number) => {
		const last = barons.filter(({ at }) => at <= second).at(-1);
		return second >= (last ? last.at + respawn : first);
	};
	const won = fightsOf(state, events).fights.flatMap((fight) => {
		const winner = winnerOf(fight);
		const last = (fight.at(-1) as Death).at;
		return winner && isUp(last)
			? [{ last, winner, lone: fight.length === 1, baron: false }]
			: [];
	});
	for (const { at, side } of barons) {
		const fight = won
			.filter(
				(f) => f.winner === side && f.last <= at && at <= f.last + CONVERTED,
			)
			.at(-1);
		if (fight) fight.baron = true;
	}
	return won.map(({ lone, baron }) => ({ lone, baron }));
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
