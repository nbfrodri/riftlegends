import type { Role } from "@rift-legends/contracts";
import { type DecisionOption, rankOptions } from "../club-ai/decide";
import type { TransferWindow } from "../market/windows";
import type { Career } from "./career";
import { awaitsAnswer } from "./market-budget";
import { tradersOn, windowsOf } from "./market-calendar";
import {
	contractOf,
	type MarketPlayer,
	type MarketState,
	playerIn,
} from "./market-people";
import { pursuerFor, type Values } from "./market-pursuit";
import { type Gap, profileOf, type Squad, squadsOf } from "./market-squads";
import { optionsFor, type Purse, type Pursuit } from "./market-talks";
import { isUsers } from "./negotiation";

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
	readonly trades: (team: string) => boolean;
	readonly values: Values;
}

export const openDay = (
	state: MarketState,
	round: Round,
	vacancy: Day["vacancy"],
): Day => ({
	...round,
	vacancy,
	trades: tradersOn(state.season, "transfer", round.day),
	values: new Map(),
});

export const windowOn = (
	{ season }: Pick<MarketState, "season">,
	{ windows, day }: Round,
	club: string,
) =>
	windowsOf(windows, season, club).find(
		(window) => window.openDay <= day && day <= window.closeDay,
	);

/** The clubs still waiting for this free agent's or the user's answer. */
export const waitingFor = ({ market }: Career, player: string) =>
	market.negotiations.filter(
		(offer) =>
			"player" in offer && offer.player === player && awaitsAnswer(offer),
	);

/**
 * The free agents of a position that nobody needs to fill a vacancy, once
 * those thinking about replacing a starter are gone.
 */
function sparePlayers(state: MarketState, role: Role) {
	const { clubs, spare } = squadsOf(state);
	const leaving = new Set(
		state.career.market.negotiations.flatMap((offer) =>
			"player" in offer &&
			offer.status === "interested" &&
			clubs.get(offer.from)?.starters.has(role) &&
			playerIn(state, offer.player)?.role === role
				? [offer.player]
				: [],
		),
	);
	return spare(role) - leaving.size;
}

/**
 * Whether the club can take him from where he is. Nobody changes club twice in
 * a season, and no AI club loses its only player in a position unless there are
 * free agents `left` to replace him in time (M2). The user always gets a stop
 * to answer in.
 */
function isAvailable(
	state: MarketState,
	round: Day,
	club: string,
	player: MarketPlayer,
	left: number,
) {
	const { career, season } = state;
	const { id, team } = player;
	if (team === club || career.market.joined[id] === season.year) return false;
	const suitors = waitingFor(career, id);
	if (team === null) {
		const rivals = suitors.filter(({ from }) => !isUsers(career, from));
		return rivals.length < MAX_RIVALS;
	}
	const window = windowOn(state, round, team);
	if (suitors.length || !window || !round.trades(team)) return false;
	const squads = squadsOf(state);
	if (isUsers(career, team)) {
		const own = windowOn(state, round, club);
		return (
			window.closeDay >= round.until &&
			own !== undefined &&
			own.closeDay >= round.until
		);
	}
	if (squads.covered(player)) return true;
	return window.closeDay > round.day && left >= 0;
}

/**
 * Whether paying what he is worth would take from the user, without asking,
 * the only one who plays his position: no club does that.
 */
const wouldStrand = (state: MarketState, { player, fee }: Pursuit) =>
	isUsers(state.career, player.team) &&
	!squadsOf(state).covered(player) &&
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
	const left = sparePlayers(state, gap.role) - (gap.starter ? 1 : 0);
	// Replacing a starter takes no free agent from the clubs that have none.
	const freeToSign = !gap.starter || left >= 0;
	const pursuit = pursuerFor(state, squad, round.values);
	const need = gap.starter ? "weakness" : round.vacancy;
	const than = gap.starter?.level ?? squad.level;
	const wanted = new Map<string, Pursuit>();
	const options: DecisionOption[] = [];
	for (const player of squadsOf(state).byRole.get(gap.role) ?? []) {
		if (
			(player.team === null && !freeToSign) ||
			!fits(state, squad, gap, player) ||
			!isAvailable(state, round, squad.team, player, left)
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
