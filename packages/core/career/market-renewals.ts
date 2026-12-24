import { inTurn, type MarketStep } from "./market-deals";
import type { MarketState } from "./market-people";
import { purseFor, pursuerFor, type Values } from "./market-pursuit";
import { type Squad, squadsOf } from "./market-squads";
import { pursue } from "./market-talks";
import { isUsers } from "./negotiation";

// The AI clubs' renewals as their contracts end (plan 17, R5; plan 52, K1;
// #1619): each one offers to its starters, by the same rounds as the user.
// Substitutes and whoever does not agree leave free.

/** The starters of `squad` whose contract has ended, the best first. */
function endedIn({ career, season }: MarketState, { starters }: Squad) {
	const signed = new Set<string>(
		career.contracts.flatMap((contract) =>
			"player" in contract && contract.untilSeason >= season.year
				? [contract.player]
				: [],
		),
	);
	return [...starters.values()]
		.filter(({ id }) => !signed.has(id))
		.sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1));
}

export function renewSquads(start: MarketState): MarketStep {
	const values: Values = new Map();
	const clubs = [...squadsOf(start).clubs.values()].filter(
		({ team }) => !isUsers(start.career, team),
	);
	return inTurn(start.career, clubs, (own, squad) => {
		const pursuit = pursuerFor(start, squad, values);
		const ended = endedIn(start, squad);
		return inTurn(own, ended, (career, player) => {
			const state = { ...start, career };
			const others = ended.length - 1 - ended.indexOf(player);
			const purse = purseFor(state, squad.team, others);
			return purse
				? pursue(state, pursuit(player, "renewal", squad.level), purse)
				: { career, facts: [] };
		});
	});
}
