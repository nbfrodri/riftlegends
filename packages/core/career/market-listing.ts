import type { ClubDecision, PlayerContract } from "@rift-legends/contracts";
import { reject } from "../server/reject";
import type { Career } from "./career";
import type { MarketStep } from "./market-deals";
import { type MarketState, playerIn } from "./market-people";
import type { MarketOutcome } from "./negotiation";
import { withMarket } from "./request-wishes";

// How a club puts one of its players up for sale (plan 17, market screen, K1;
// #1882). It is the same for the user's club and the AI's.

type PlayerId = PlayerContract["player"];

/** Whether his club has `player` up for sale. */
export const isListed = ({ market }: Career, player: PlayerId) =>
	market.listed.includes(player);

/** The career with `player` for sale or not, and the fact that tells it. */
export function markListed(
	career: Career,
	player: PlayerId,
	listed: boolean,
	/** Why an AI club does it. */
	decision?: ClubDecision,
): MarketStep {
	const others = career.market.listed.filter((id) => id !== player);
	return {
		career: withMarket(career, {
			listed: listed ? [...others, player] : others,
		}),
		facts: [
			{ type: "market.listed", player, listed, ...(decision && { decision }) },
		],
	};
}

/** Puts a player of `team` up for sale or takes him off it, on any day. */
export function setListedFrom(
	state: MarketState,
	{
		team,
		player,
		listed,
		decision,
	}: {
		readonly team: string;
		readonly player: PlayerId;
		readonly listed: boolean;
		readonly decision?: ClubDecision;
	},
): MarketOutcome {
	if (playerIn(state, player)?.team !== team) return reject("wrong-action");
	if (isListed(state.career, player) === listed) return reject("no-change");
	return { ok: true, ...markListed(state.career, player, listed, decision) };
}
