import type {
	MarketSearches,
	PlayerNeed,
	StaffId,
} from "@rift-legends/contracts";
import { reject } from "../../server/reject";
import type { CareerState } from "../career";
import { clubMarket } from "../market-appraisal";
import { marketNow } from "../market-commands";
import type { MarketState } from "../market-people";
import { teamPositions } from "../staff";
import { staffIn } from "../staff-people";
import { searchTerms } from "./report";
import { empty, record } from "./state";

function available(state: MarketState) {
	const { career } = state;
	const posts = teamPositions(career, career.team);
	const { analysts, assistantCoach, sportingDirector } = posts;
	const eligible = [...analysts, assistantCoach, sportingDirector];
	return eligible.flatMap((person) => {
		if (!person || career.searches?.running.some((s) => s.person === person))
			return [];
		const member = staffIn(state, person);
		if (member?.team !== career.team) return [];
		const { confidence, days } = searchTerms(member.attributes.talentSpotting);
		return [{ person, days, confidence }];
	});
}

export function marketSearches(state: CareerState): MarketSearches | null {
	const market = clubMarket(state);
	return market
		? { ...(market.career.searches ?? empty), available: available(market) }
		: null;
}

export function startSearch(
	state: CareerState,
	{ person, need }: { person: StaffId; need: PlayerNeed },
) {
	const market = marketNow(state);
	if (!market.ok) return market;
	const scout = available(market).find((own) => own.person === person);
	if (!scout) return reject("wrong-action");
	const { day } = market;
	const { career, facts } = record(market.career, {
		type: "search.started",
		person,
		need,
		day,
		until: day + scout.days,
	});
	return { ok: true as const, state: { ...state, career }, facts };
}

export function cancelSearch(
	state: CareerState,
	{ person }: { person: StaffId },
) {
	if (!state.career?.searches?.running.some((own) => own.person === person))
		return reject("wrong-action");
	const { career, facts } = record(state.career, {
		type: "search.finished",
		person,
		found: { closed: "cancelled" },
	});
	return { ok: true as const, state: { ...state, career }, facts };
}
