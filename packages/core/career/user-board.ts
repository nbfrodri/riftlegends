import type { SeasonSession } from "../competition/handlers";
import type { Career } from "./career";
import { resolveObjectives } from "./objectives";
import { withClosedSeason } from "./offer-flow";
import { sackingReason } from "./sacking";
import { currentSeason, isProtectedYear } from "./sacking-state";
import { leaveStaff } from "./staff";
import { dayOf, withoutUser } from "./waiting";

/**
 * What the user's board says of `season` after a command: its new verdicts
 * and, if they end the stint, the sacking, which leaves the season to the AI
 * and starts the wait for offers (D7, W1).
 */
export function userBoard(career: Career, season: SeasonSession) {
	const verdicts =
		season.season && !career.sacked
			? resolveObjectives(
					season.season,
					career.team,
					career.objectives,
					career.verdicts.map(({ objective }) => objective),
				)
			: [];
	if (!season.season || !verdicts.length)
		return { changes: { season }, facts: [] };
	const judged = { season, verdicts: [...career.verdicts, ...verdicts] };
	const resolved = verdicts.map((verdict) => ({
		type: "career.objectiveResolved",
		...verdict,
	}));
	const sacked = sackedBy({ ...career, ...judged });
	if (!sacked) return { changes: judged, facts: resolved };
	const day = dayOf(season);
	const left = leaveStaff({ ...career, season }, day);
	const { staffPositions, tenures } = left.career;
	return {
		changes: {
			...judged,
			staffPositions,
			tenures,
			season: withoutUser(season),
			// What the club wins from here on is not the user's.
			records: withClosedSeason(career, season.season),
			sacked,
			waitingSince: day,
		},
		facts: [
			...resolved,
			{ type: "career.sacked", ...sacked },
			{ type: "career.vacancyOpened", team: career.team },
			{ type: "career.waitingStarted", day, until: sacked.season + 1 },
			...left.facts,
		],
	};
}

/** Each new verdict can end the stint, except in its first season (D10). */
function sackedBy(career: Career): Career["sacked"] {
	const { history, sacking } = career;
	if (!sacking || isProtectedYear(career)) return null;
	const season = currentSeason(career);
	const reason = season && sackingReason([...history, season]);
	return season && reason ? { season: season.season, reason } : null;
}
