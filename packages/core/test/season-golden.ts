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
