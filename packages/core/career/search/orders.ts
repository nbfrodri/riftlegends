import type {
	MarketSearches,
	PlayerNeed,
	SavedSearches,
	StaffId,
} from "@rift-legends/contracts";
import { reject } from "../../server/reject";
import type { CareerState } from "../career";
import { clubMarket } from "../market-appraisal";
import { closedTo } from "../market-calendar";
import { marketNow } from "../market-commands";
import { type MarketState, playerIn, playsIn } from "../market-people";
import { usualSalary } from "../market-seen";
import { lastSeriesDay } from "../season-days";
import { teamPositions } from "../staff";
import { staffIn } from "../staff-people";
import { searchTerms } from "./report";
import { empty, record } from "./state";

function available(state: MarketState) {
	const { career, season, day } = state;
	// A list that comes after the last series would never come.
	const last = lastSeriesDay(season) ?? day;
	const posts = teamPositions(career, career.team);
	const { analysts, assistantCoach, sportingDirector } = posts;
	const eligible = [...analysts, assistantCoach, sportingDirector];
	return eligible.flatMap((person) => {
		if (!person || career.searches?.running.some((s) => s.person === person))
			return [];
		const member = staffIn(state, person);
		if (member?.team !== career.team) return [];
		const { confidence, days } = searchTerms(member.attributes.talentSpotting);
		const until = day + days;
		return [{ person, days, until, inTime: until <= last, confidence }];
	});
}

/** With what is not saved: how sure they are, and each one's wage and club. */
function readList(
	state: MarketState,
	{ found, ...order }: SavedSearches["lists"][number],
): MarketSearches["lists"][number] {
	const member = staffIn(state, order.person);
	const confidence =
		member?.team === state.career.team
			? searchTerms(member.attributes.talentSpotting).confidence
			: null;
	const list = { ...order, confidence };
	if (!("candidates" in found)) return { ...list, found };
	const { career, season, day } = state;
	const isClosed = closedTo(season, career.team, day);
	const candidates = found.candidates.map((own) => {
		const player = playerIn(state, own.player);
		const club = player?.team ?? null;
		const usual =
			player && playsIn(state, player) ? usualSalary(state, player) : null;
		return {
			...own,
			salary: usual && { min: usual.min, max: usual.max },
			signed:
				(state.career.market.joined[own.player] ?? list.year - 1) >= list.year,
			clubClosed: isClosed(club),
		};
	});
	return { ...list, found: { candidates } };
}

export function marketSearches(state: CareerState): MarketSearches | null {
	const market = clubMarket(state);
	if (!market) return null;
	const { running, lists } = market.career.searches ?? empty;
	return {
		running,
		lists: lists.map((list) => readList(market, list)),
		available: available(market),
	};
}

export function startSearch(
	state: CareerState,
	{ person, need }: { person: StaffId; need: PlayerNeed },
) {
	const market = marketNow(state);
	if (!market.ok) return market;
	const scout = available(market).find((own) => own.person === person);
	if (!scout?.inTime) return reject("wrong-action");
	const { day } = market;
	const { career, facts } = record(market.career, {
		type: "search.started",
		person,
		need,
		day,
		until: scout.until,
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
