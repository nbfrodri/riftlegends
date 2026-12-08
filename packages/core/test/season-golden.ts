import { createHash } from "node:crypto";
import { encodeFact } from "@rift-legends/contracts";
import {
	realSeason,
	realSeasonContentVersion,
	replaySeason,
} from "../competition/season-replay.fixtures";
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

export const seasonYearGoldenCase: GoldenCase = {
	module: "season-year",
	seed: SEASON_SEED,
	content: () => realSeasonContentVersion(SEASON_SEED),
	facts: () => seasonYearGoldenLog(replaySeason(realSeason(SEASON_SEED)).log),
};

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
