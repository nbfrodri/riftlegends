import {
	type ClubDecision,
	type PlayerContract,
	ROLES,
} from "@rift-legends/contracts";
import { inTurn, type MarketStep } from "./market-deals";
import {
	everyone,
	isUsers,
	type MarketPlayer,
	type MarketState,
} from "./market-people";
import { purseFor, pursuerFor, type Values } from "./market-pursuit";
import { type Squad, squadsOf } from "./market-squads";
import { pursue } from "./market-talks";

// The AI clubs' renewals as their contracts end (plan 17, R5; plan 52, K1;
// #1619, #1763): each one offers to its starters, and to the substitutes its
// manager wants, by the same rounds as the user. The others leave free.

/** Who has a contract in the season of `state`. */
const signedIn = ({ career, season }: MarketState) =>
	new Set<string>(
		career.contracts.flatMap((contract) =>
			"player" in contract && contract.untilSeason >= season.year
				? [contract.player]
				: [],
		),
	);

/** Those of a club whose contract has ended: its starters, the best first. */
function endedIn(state: MarketState, { team, starters }: Squad) {
	const signed = signedIn(state);
	const hadOne = new Set<string>(
		state.career.contracts.flatMap((contract) =>
			"player" in contract ? [contract.player] : [],
		),
	);
	const isEnded = ({ id }: MarketPlayer) => !signed.has(id);
	const first = [...starters.values()]
		.filter(isEnded)
		.sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1));
	// Whoever fills in from the staff is not offered a player's contract.
	const others = squadsOf(state)
		.sparesOf(team)
		.filter((spare) => hadOne.has(spare.id) && isEnded(spare))
		.reverse();
	return { starters: first, ended: [...first, ...others] };
}

/**
 * What renewing `player` is for, and how many positions the club still has to
 * fill besides his: those of the starters it asks `later` and those that nobody
 * under contract plays, which someone must (M2).
 */
function placeOf(
	state: MarketState,
	player: MarketPlayer,
	later: readonly MarketPlayer[],
) {
	const signed = signedIn(state);
	const covered = new Set(
		everyone(state.season)
			.filter(({ id, team }) => team === player.team && signed.has(id))
			.map(({ role }) => role),
	);
	const waiting = new Set(later.map(({ role }) => role));
	const open = ROLES.filter((role) => waiting.has(role) || !covered.has(role));
	return {
		need: covered.has(player.role) ? ("keep" as const) : ("renewal" as const),
		others: open.filter((role) => role !== player.role).length,
	};
}

/** Whom an AI club did not want to renew, and why. */
export type LetGo = ReadonlyMap<PlayerContract["player"], ClubDecision>;

export function renewSquads(
	start: MarketState,
): MarketStep & { readonly letGo: LetGo } {
	const values: Values = new Map();
	const letGo = new Map<PlayerContract["player"], ClubDecision>();
	const clubs = [...squadsOf(start).clubs.values()].filter(
		({ team }) => !isUsers(start.career, team),
	);
	const step = inTurn(start.career, clubs, (own, squad) => {
		const pursuit = pursuerFor(start, squad, values);
		const { starters, ended } = endedIn(start, squad);
		return inTurn(own, ended, (career, player) => {
			const state = { ...start, career };
			const index = ended.indexOf(player);
			const place = placeOf(state, player, starters.slice(index + 1));
			// A starter plays even if someone under contract could.
			const need = starters.includes(player) ? "renewal" : place.need;
			const purse = purseFor(state, squad.team, place.others);
			if (!purse) return { career, facts: [] };
			const talks = pursue(state, pursuit(player, need, squad.level), purse);
			if (talks.declined) letGo.set(player.id, talks.declined);
			return talks;
		});
	});
	return { ...step, letGo };
}
