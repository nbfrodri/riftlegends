import type {
	BoardObjective,
	Competition,
	VerdictGrade,
} from "@rift-legends/contracts";
import { splitsOf } from "../competition/stage-model";
import type { BoardSeason, ObjectiveVerdict } from "./objectives";
import type { Judged } from "./sacking";

// How a verdict was met or missed, which its trust depends on (#2236): a title
// is worth more than an objective just met, and falling one place or one round
// short, less than falling far. It is worked out of the place each verdict
// keeps, so a career saved before it is judged alike.

type Placement = Extract<BoardObjective, { kind: "placement" }>;

/** The last place of each round of a bracket: who falls in it falls together. */
const ROUND_ENDS: Partial<
	Record<Competition["stages"][number]["play"]["type"], readonly number[]>
> = {
	singleElim: [1, 2, 4, 8, 16],
	doubleElim: [1, 2, 3, 4, 6, 8, 12, 16],
};

/** What the grades read of a season: its formats and the clubs of each league. */
type Graded = Pick<BoardSeason, "formats"> & {
	readonly graph: Pick<BoardSeason["graph"], "teams">;
};

/** The worst place that meets `target`; none for the last of its league. */
const worstPlace = (target: Placement["target"], playoffs: number) =>
	({ final: 2, top4: 4, top6: 6, playoffs, notLast: undefined })[target];

/**
 * How `placement` leaves `objective`, `undefined` if just met or far away. The
 * last of its league is always far: a club that never leaves that place would
 * else be missing by little every year, in a league as small as its target.
 */
function placementGrade(
	{ formats, graph }: Graded,
	{ competition, split, target }: Placement,
	{ met, placement }: { readonly met: boolean; readonly placement: number },
): VerdictGrade | undefined {
	if (met) return placement === 1 ? "champion" : undefined;
	const format = formats.find(({ id }) => id === competition);
	const last = format && new Map(splitsOf(format)).get(split)?.at(-1);
	const worst = last && worstPlace(target, last.play.size);
	if (!worst) return undefined;
	const clubs = [...graph.teams.values()].filter(
		(club) => club.competition === competition,
	);
	if (placement >= clubs.length) return undefined;
	if (placement === worst + 1) return "onePlace";
	const round = ROUND_ENDS[last.play.type]?.find((end) => end > worst) ?? 0;
	return placement <= round && placement <= last.play.size
		? "oneRound"
		: undefined;
}

/** `verdicts` on `objectives` as the trust reads them. */
export const judged = (
	season: Graded,
	objectives: readonly BoardObjective[],
	verdicts: readonly ObjectiveVerdict[],
): Judged[] =>
	verdicts.map((verdict) => {
		const { objective: id, met } = verdict;
		const objective = objectives.find((asked) => asked.id === id);
		const grade =
			objective?.kind === "placement" && "placement" in verdict
				? placementGrade(season, objective, verdict)
				: undefined;
		return { id, met, ...(grade && { grade }) };
	});
