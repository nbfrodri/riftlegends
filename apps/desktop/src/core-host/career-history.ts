import type { careerSessionQueries, QueryOf } from "@rift-legends/contracts";
import {
	careerHistory,
	careerPlayerCareer,
	careerTeamHistory,
	careerTitles,
	realPlayerCareer,
} from "@rift-legends/core";
import type { OpenCareer } from "./career-views";
import type { HostResult } from "./host";

// The history of a career (plan 27, §3.5; #1722), told from the rows its file
// keeps of what is asked: the core never sees them (plan 13, #731).

type HistoryQuery = Extract<
	QueryOf<typeof careerSessionQueries.kinds>,
	{
		kind:
			| "career.titles"
			| "career.history"
			| "career.playerCareer"
			| "career.teamHistory";
	}
>;

const viewOf = (view: unknown): HostResult => ({ ok: true, view });

/** The answer to `query`; `null` before the career exists. */
export function careerPast(
	{ session: { state }, store }: OpenCareer,
	query: HistoryQuery,
): HostResult {
	const { career } = state;
	const season = career?.season.season;
	if (!career || !store || !season) {
		if (query.kind !== "career.playerCareer") return viewOf(null);
		const { player, content } = query.params;
		return viewOf(realPlayerCareer(state.setup.content[content](), player));
	}
	switch (query.kind) {
		case "career.titles":
			return viewOf(careerTitles(career, store.titles()));
		case "career.history": {
			const { year } = query.params;
			const closed = year === season.year ? undefined : year;
			const view = careerHistory(career, year, {
				rows: store.historyRows({ year }),
				finalOf: (title) => store.finalSeries(title, closed),
			});
			return view
				? viewOf(view)
				: { ok: false, error: { code: "unknown-year", params: {} } };
		}
		case "career.playerCareer": {
			const { player } = query.params;
			const now = season.content.content.players.find((p) => p.id === player);
			const rows = store.historyRows({ player, club: now?.team ?? null });
			return viewOf(careerPlayerCareer(career, player, rows));
		}
		case "career.teamHistory": {
			const { team } = query.params;
			const rows = store.historyRows({ team });
			return viewOf(careerTeamHistory(career, team, rows));
		}
	}
}
