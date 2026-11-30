import { loadRealContent } from "../content";
import cblol from "../content/real/formats/cblol.json";
import firstStand from "../content/real/formats/first-stand.json";
import lck from "../content/real/formats/lck.json";
import lcp from "../content/real/formats/lcp.json";
import lcs from "../content/real/formats/lcs.json";
import lec from "../content/real/formats/lec.json";
import lpl from "../content/real/formats/lpl.json";
import msi from "../content/real/formats/msi.json";
import worlds from "../content/real/formats/worlds.json";
import { contentVersionOf } from "../version";
import { accepted, client } from "./season.fixtures";

/** The real exhibition season (six leagues and three international events). */
export function realSeason(seed: number) {
	const { match, season } = loadRealContent();
	return {
		year: season,
		seed,
		competitions: [lck, lpl, lec, lcp, lcs, cblol, firstStand, msi, worlds],
		teams: match.teams.flatMap(({ id, league, seed: rank }) =>
			league ? [{ id, competition: league, region: league, rank }] : [],
		),
	};
}

/**
 * Content version of the real season's golden: the real content plus the
 * formats and teams that `season.create` carries, so a data update
 * regenerates it without a `SIM_VERSION` bump.
 */
export const realSeasonContentVersion = (seed: number) =>
	contentVersionOf({
		content: loadRealContent().version,
		season: realSeason(seed),
	});

/**
 * Plays `days` match days (all when omitted) and returns the fact log, each
 * fact with the day it was played (`null` for the creation), so a golden
 * diff names the first day and fact that changed.
 */
export function replaySeason(
	body: object,
	days = Number.POSITIVE_INFINITY,
	options: {
		/** Plays each day this many series at a time. */
		batch?: number;
		/** Called after each day, e.g. to time it. */
		onDay?: () => void;
	} = {},
) {
	const core = client();
	const log: { day: number | null; fact: object }[] = accepted(
		core.send("season.create", body),
	).facts.map((fact) => ({ day: null, fact }));
	const overview = () => {
		const result = core.query("season.overview", {});
		if (!result.ok) throw new Error("overview");
		return (result.view as { day: number | null }).day;
	};
	let played = 0;
	for (let day = overview(); day !== null && played < days; day = overview()) {
		do {
			const result = accepted(
				core.send("season.playDay", { day, maxSeries: options.batch }),
			);
			for (const fact of result.facts) log.push({ day, fact });
		} while (options.batch && overview() === day);
		options.onDay?.();
		played++;
	}
	return { played, log };
}
