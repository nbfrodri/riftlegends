import { type DecisionOption, rankOptions } from "../club-ai/decide";
import type { TransferWindow } from "../market/windows";
import type { Career } from "./career";
import { awaitsAnswer } from "./market-budget";
import { tradersOn } from "./market-calendar";
import { type Cover, coverOf, isCovered } from "./market-cover";
import { leavesTooMany } from "./market-imports";
import {
	contractOf,
	isUsers,
	type MarketPlayer,
	type MarketState,
} from "./market-people";
import { pursuerFor, type Values } from "./market-pursuit";
import { type Gap, profileOf, type Squad, squadsOf } from "./market-squads";
import { optionsFor, type Purse, type Pursuit } from "./market-talks";

// Whom an AI club goes for (plan 17, M1 and M2; #1619): who can leave where he
// is, who improves the club and who it can pay, by its manager's breakdown.

/** The AI clubs that go for the same free agent, so that he can choose. */
const MAX_RIVALS = 2;
/** A newcomer has to beat a weak starter by more than this. */
const MIN_GAIN = 2;

/** The day of a round: its windows, and the day the season plays next. */
export interface Round {
	readonly windows: readonly TransferWindow[];
	readonly day: number;
	readonly until: number;
}

export interface Day extends Round {
	/** What a vacancy weighs today: more on the last day to fill it. */
	readonly vacancy: "vacancy" | "lastDay";
	/** Whether imports can pass the slots: the last way to complete a squad. */
	readonly beyondSlots: boolean;
	readonly trades: (team: string) => boolean;
	/** Whether a club can still sign the day after. */
	readonly tradesNext: (team: string) => boolean;
	/** Whether it can at the user's next stop. */
	readonly tradesAtStop: (team: string) => boolean;
	readonly values: Values;
}

export const openDay = (
	state: MarketState,
	round: Round,
	vacancy: Day["vacancy"],
): Day => ({
	...round,
	vacancy,
	beyondSlots: false,
	trades: tradersOn(state.season, "transfer", round.day),
	tradesNext: tradersOn(state.season, "transfer", round.day + 1),
	tradesAtStop: tradersOn(state.season, "transfer", round.until),
	values: new Map(),
});

/** The clubs still waiting for this free agent's or the user's answer. */
export const waitingFor = ({ market }: Career, player: string) =>
	market.negotiations.filter(
		(offer) =>
			"player" in offer && offer.player === player && awaitsAnswer(offer),
	);

/**
 * Whether the user, who answers at their next stop, does it in time: before
 * either club is locked, or the buyer has to sign someone else.
 */
function canWait(
	state: MarketState,
	{ trades, tradesAtStop, vacancy }: Day,
	club: string,
	{ team, role }: MarketPlayer,
) {
	if (vacancy === "lastDay" || team === null) return false;
	if (!tradesAtStop(team) || !tradesAtStop(club)) return false;
	const atStop = { trades, tradesNext: tradesAtStop };
	return !coverOf(state, role, atStop).runsOut(club);
}

/**
 * Whether the club can go for him where he is. Nobody changes club twice in a
 * season, and the user always gets a stop to answer in.
 */
function isAvailable(
	state: MarketState,
	round: Day,
	club: string,
	player: MarketPlayer,
	cover: Cover,
) {
	const { career, season } = state;
	const { id, team } = player;
	if (team === club || career.market.joined[id] === season.year) return false;
	const suitors = waitingFor(career, id);
	if (team === null) {
		const rivals = suitors.filter(({ from }) => !isUsers(career, from));
		return rivals.length < MAX_RIVALS && !cover.refusal(player, club);
	}
	if (suitors.length || !round.trades(team)) return false;
	if (isUsers(career, team) && !canWait(state, round, club, player))
		return false;
	return (
		!cover.refusal(player, club) &&
		(round.beyondSlots || !leavesTooMany(state, player))
	);
}

/**
 * Whether paying what he is worth would take from the user, without asking,
 * the only one who plays his position: no club does that.
 */
const wouldStrand = (state: MarketState, { player, fee }: Pursuit) =>
	isUsers(state.career, player.team) &&
	!isCovered(state, player) &&
	fee >= (contractOf(state, player.id)?.buyout ?? fee + 1);

/** Who fills the gap: anyone in a vacancy, a better starter in a weakness. */
const fits = (
	state: MarketState,
	{ team }: Squad,
	{ starter }: Gap,
	player: MarketPlayer,
) =>
	!starter ||
	(player.level > starter.level + MIN_GAIN &&
		squadsOf(state).wouldStart(player, team));

/** The players the club wants for the gap and can pay, the best first. */
export function shortlist(
	state: MarketState,
	round: Day,
	squad: Squad,
	gap: Gap,
	purse: Purse,
): Pursuit[] {
	const cover = coverOf(state, gap.role, round);
	const pursuit = pursuerFor(state, squad, round.values);
	const need = gap.starter ? "weakness" : round.vacancy;
	const than = gap.starter?.level ?? squad.level;
	const wanted = new Map<string, Pursuit>();
	const options: DecisionOption[] = [];
	for (const player of squadsOf(state).byRole.get(gap.role) ?? []) {
		if (
			!fits(state, squad, gap, player) ||
			!isAvailable(state, round, squad.team, player, cover)
		)
			continue;
		const own = pursuit(player, need, than);
		if (wouldStrand(state, own)) continue;
		for (const option of optionsFor(own, purse)) {
			wanted.set(option.id, own);
			options.push(option);
		}
	}
	const ranked = rankOptions(options, profileOf(state, squad.team))
		.filter(({ blocked, total }) => !blocked.length && total > 0)
		.flatMap(({ id }) => wanted.get(id) ?? []);
	return [...new Set(ranked)];
}
