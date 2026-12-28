import type { ClubDecision, PlayerContract } from "@rift-legends/contracts";
import { max } from "../math/int";
import { inTurn, type MarketStep } from "./market-deals";
import { isUsers, type MarketPlayer, type MarketState } from "./market-people";
import { purseFor, pursuerFor, type Values } from "./market-pursuit";
import { type Squad, squadsOf } from "./market-squads";
import { pursue } from "./market-talks";

// The AI clubs' renewals as their contracts end (plan 17, R5; plan 52, K1;
// #1619, #1763): each one offers to its starters, and to the substitutes its
// manager wants, by the same rounds as the user. The others leave free.

/** Those of a club whose contract has ended: its starters, the best first. */
function endedIn(state: MarketState, { team, starters }: Squad) {
	const { career, season } = state;
	const signed = new Set<string>(
		career.contracts.flatMap((contract) =>
			"player" in contract && contract.untilSeason >= season.year
				? [contract.player]
				: [],
		),
	);
	const hadOne = new Set<string>(
		career.contracts.flatMap((contract) =>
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
	return [
		...first.map((player) => ({ player, need: "renewal" as const })),
		...others.map((player) => ({ player, need: "keep" as const })),
	];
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
		const ended = endedIn(start, squad);
		const starters = ended.filter(({ need }) => need === "renewal").length;
		return inTurn(own, ended, (career, { player, need }) => {
			const state = { ...start, career };
			const index = ended.findIndex((other) => other.player === player);
			const others = max(0, starters - 1 - index);
			const purse = purseFor(state, squad.team, others);
			if (!purse) return { career, facts: [] };
			const talks = pursue(state, pursuit(player, need, squad.level), purse);
			if (talks.declined) letGo.set(player.id, talks.declined);
			return talks;
		});
	});
	return { ...step, letGo };
}
