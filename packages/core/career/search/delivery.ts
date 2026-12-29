import type { Career } from "../career";
import { inTurn, type MarketStep } from "../market-deals";
import { staffIn } from "../staff-people";
import { searchPlayers } from "./players";
import { record } from "./state";

/** After yesterday's deals, before today's series. Everyone due today is
 * back at their post, even when several reports arrive together. */
export function deliverSearches(career: Career, day: number): MarketStep {
	const { searches } = career;
	const { season } = career.season;
	if (!season || !searches?.running.length) return { career, facts: [] };
	const due = searches.running.filter((order) => order.until <= day);
	const running = searches.running.filter((order) => order.until > day);
	const state = {
		career: { ...career, searches: { ...searches, running } },
		season,
		day,
	};
	return inTurn(career, due, (current, { person, need }) => {
		const member = staffIn(state, person);
		if (member?.team !== career.team)
			return record(current, {
				type: "search.finished",
				person,
				found: { closed: "leftClub" },
			});
		const { candidates, limit } = searchPlayers(
			state,
			need,
			member.attributes.talentSpotting,
			(id) => career.market.joined[id] !== season.year,
		);
		const found =
			limit === null
				? {
						candidates: candidates.map(({ player, reasons, interest }) => ({
							player,
							reasons,
							interest,
						})),
					}
				: { limit };
		return record(current, { type: "search.finished", person, found });
	});
}
