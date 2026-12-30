import type { Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career, CareerState } from "./career";
import { type Asked, clubObjectives } from "./club-objectives";
import {
	type BoardSeason,
	pendingObjectives,
	resolveObjectives,
} from "./objectives";
import type { SeasonResult } from "./sacking";
import { judged } from "./verdict-grade";

/** The first year with the club: its board cannot sack in it (D10). */
export const isProtectedYear = ({ history }: Pick<Career, "history">) =>
	!history.length;

/**
 * The verdicts of the season in play so far, or `null` before the first. A
 * missed objective inherited with the club (C7) is left out: it takes no
 * trust; met, it counts as any other.
 */
export function currentSeason({
	season: { season },
	objectives,
	verdicts,
}: Pick<Career, "season" | "objectives" | "verdicts">): SeasonResult | null {
	if (!season || verdicts.length === 0) return null;
	const inherited = new Set(
		objectives.flatMap((objective) =>
			objective.inherited ? [objective.id] : [],
		),
	);
	return {
		season: season.year,
		objectives: judged(season, objectives, verdicts).filter(
			({ id, met }) => met || !inherited.has(id),
		),
	};
}

/**
 * The season in play as the board weighs it: its verdicts so far and how many
 * more can cost trust. An inherited objective takes none, so it is not one.
 */
export function seasonInPlay(
	career: Pick<Career, "season" | "objectives" | "verdicts" | "team">,
): SeasonResult {
	const { objectives, verdicts, team } = career;
	const { season } = career.season;
	const given = verdicts.map(({ objective }) => objective);
	return {
		season: season?.year ?? 0,
		objectives: currentSeason(career)?.objectives ?? [],
		pending: season
			? pendingObjectives(season, team, objectives, given).filter(
					({ inherited }) => !inherited,
				).length
			: 0,
	};
}

/**
 * The history of a career saved before its verdicts had a grade (#2236): the
 * last season gets them from its facts, so a near miss weighs as one also in
 * the season in play. Earlier seasons no longer count.
 */
export function gradedHistory(
	{ history, team, ...asked }: Pick<Career, "history" | "team"> & Asked,
	closed: BoardSeason | null,
): Career["history"] {
	const last = history.at(-1);
	if (!closed || last?.season !== closed.year || !closed.graph.teams.has(team))
		return history;
	const { objectives } = clubObjectives(closed, asked)(team);
	const verdicts = resolveObjectives(closed, team, objectives, []);
	const graded = judged(closed, objectives, verdicts);
	return [
		...history.slice(0, -1),
		{
			...last,
			objectives: last.objectives.map(
				(kept) =>
					graded.find(({ id, met }) => id === kept.id && met === kept.met) ??
					kept,
			),
		},
	];
}

/**
 * The `career.enableSacking` command (plan 14 §6, I6): only a career saved
 * before the option, and only once. The option is fixed otherwise (D11).
 */
export function enableSacking(state: CareerState): Outcome<CareerState> {
	const { career } = state;
	if (!career || career.sacking || career.sackingChosen)
		return reject("wrong-action");
	return {
		ok: true,
		state: { ...state, career: { ...career, sacking: true } },
		facts: [{ type: "career.sackingEnabled" }],
	};
}
