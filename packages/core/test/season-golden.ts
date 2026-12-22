import { createHash } from "node:crypto";
import { encodeFact } from "@rift-legends/contracts";
import { yearAwards } from "../career/awards";
import { PROJECTED_FACTS, projectFacts } from "../career/projections";
import {
	realSeason,
	realSeasonContentVersion,
	replaySeason,
} from "../competition/season-replay.fixtures";
import { buildStageGraph } from "../competition/stage-graph";
import { loadRealContent } from "../content";
import type { Fact } from "../server/dispatcher";
import { SIM_VERSION } from "../version";
import { assertGolden, type GoldenCase } from "./golden";

/** The first match days of the real season with a fixed seed (#584, #656). */
export const SEASON_SEED = 9;
export const SEASON_DAYS = 3;

/**
 * One line per fact with its day, position, type and a short hash of the fact.
 * The whole log is about 4 MB (mostly `match.event`); this one is about 400 KB
 * and a diff still names the first day and fact that changed.
 */
const seasonGoldenLog = (
	log: readonly { day: number | null; fact: object }[],
) =>
	log.map(({ day, fact }) => {
		const { position, type } = fact as { position: number; type: string };
		const hash = createHash("sha256").update(encodeFact(fact));
		return { day, position, type, sha256: hash.digest("hex").slice(0, 16) };
	});

export const seasonGoldenCase: GoldenCase = {
	module: "season",
	seed: SEASON_SEED,
	content: () => realSeasonContentVersion(SEASON_SEED),
	facts: () =>
		seasonGoldenLog(replaySeason(realSeason(SEASON_SEED), SEASON_DAYS).log),
};

/** Fails, naming the first differing line, when `log` differs from the golden. */
export const assertSeasonGolden = (
	log: Parameters<typeof seasonGoldenLog>[0],
) =>
	assertGolden("season", SEASON_SEED, seasonGoldenLog(log), undefined, {
		sim: SIM_VERSION,
		content: realSeasonContentVersion(SEASON_SEED),
	});

/**
 * A whole year is about 4 MB of facts (mostly `match.event`), too much for one
 * line per fact. One line per match day instead (`null` for the creation):
 * how many facts it played and a hash of all of them in order. A diff still
 * names the first day that changed.
 */
const seasonYearGoldenLog = (
	log: readonly { day: number | null; fact: object }[],
) => {
	const days = new Map<number | null, ReturnType<typeof createHash>>();
	const counts = new Map<number | null, number>();
	for (const { day, fact } of log) {
		const hash = days.get(day) ?? createHash("sha256");
		days.set(day, hash.update(encodeFact(fact)).update("\n"));
		counts.set(day, (counts.get(day) ?? 0) + 1);
	}
	return [...days].map(([day, hash]) => ({
		day,
		facts: counts.get(day),
		sha256: hash.digest("hex").slice(0, 16),
	}));
};

// Use the very same official results as the year replay, in a career.
function yearRows(log: ReturnType<typeof replaySeason>["log"]) {
	const { match } = loadRealContent();
	const facts: Fact[] = [
		{ type: "career.created", team: "Gen.G", position: 0 },
	];
	const projected = new Set<string>(PROJECTED_FACTS);
	for (const { fact } of log) {
		const row = fact as Fact;
		if (projected.has(row.type))
			facts.push({ ...row, position: row.position + 1 });
	}
	return projectFacts(null, facts, match.teams).rows;
}

export function yearRanking(log: ReturnType<typeof replaySeason>["log"]) {
	const { rankingWeeks } = yearRows(log);
	return rankingWeeks.filter((row) => row.week === rankingWeeks.at(-1)?.week);
}

function awardsLog(log: ReturnType<typeof replaySeason>["log"]) {
	const { competitions, teams, year } = realSeason(SEASON_SEED);
	const result = buildStageGraph(competitions, teams);
	if (!result.ok) throw Error(result.error.code);
	const awards = yearAwards(result.graph, yearRows(log), year);
	return [...awards.competitions, ...awards.leagues];
}

/** The year goldens share one replay when regenerated, none for a header check. */
export function yearGoldenCases(): GoldenCase[] {
	let log: ReturnType<typeof replaySeason>["log"] | undefined;
	const replay = () => (log ??= replaySeason(realSeason(SEASON_SEED)).log);
	// Hashing the season's content takes half a second: once for the three.
	let version: number | undefined;
	const versions = {
		seed: SEASON_SEED,
		content: () => (version ??= realSeasonContentVersion(SEASON_SEED)),
	};
	return [
		{
			...versions,
			module: "season-year",
			facts: () => seasonYearGoldenLog(replay()),
		},
		{ ...versions, module: "ranking", facts: () => yearRanking(replay()) },
		{ ...versions, module: "awards", facts: () => awardsLog(replay()) },
	];
}

/** Fails, naming the first differing day, when `log` differs from the golden. */
export const assertSeasonYearGolden = (
	log: Parameters<typeof seasonYearGoldenLog>[0],
) =>
	assertGolden(
		"season-year",
		SEASON_SEED,
		seasonYearGoldenLog(log),
		undefined,
		{ sim: SIM_VERSION, content: realSeasonContentVersion(SEASON_SEED) },
	);

/** The awards of that same year (plan 27, A8), from the log already played. */
export const assertAwardsGolden = (log: Parameters<typeof awardsLog>[0]) =>
	assertGolden("awards", SEASON_SEED, awardsLog(log), undefined, {
		sim: SIM_VERSION,
		content: realSeasonContentVersion(SEASON_SEED),
	});
