import { type Stage, splitsOf } from "../competition/stage-model";
import type { CoachPost, Honour, Title } from "./history";
import type { MailContext } from "./mail/threads";
import type { RankingContext } from "./ranking-projection";
import type { PendingGames } from "./stat-rows";

interface CreatedStage extends Pick<Stage, "name"> {
	id: string;
	play?: { type: string; grandFinal?: number | null };
}

export interface SeasonCreated {
	year: number;
	competitions: { id: string; stages: CreatedStage[] }[];
}

/** The last series of a final not finished yet: its winner may be champion. */
export interface Candidate {
	readonly winner: string;
	readonly loser: string;
	readonly score: readonly [number, number];
	readonly mvp: Honour["mvp"];
}

/** A split and the stage that gives its title, if any does. */
interface Split {
	/** Empty in a competition without splits. */
	readonly split: string;
	readonly stages: readonly string[];
	readonly title: string | null;
	/** Whether a final decides it, and not a table. */
	readonly final: boolean;
}

/** What the fold keeps between commands: the season being played. */
export interface ProjectionContext {
	/** The club the career manages. */
	readonly team: string;
	/** The day of the season of the last series recorded, or of the user's that waits. */
	readonly day: number;
	/** `null` between `career.created` and the first season. */
	readonly year: number | null;
	/** The last stage of each competition: its first place wins the title. */
	readonly finals: Readonly<Record<string, string>>;
	/** The splits of each competition, and the stage that gives their title. */
	readonly splits: Readonly<Record<string, readonly Split[]>>;
	/** The latest series of each final not finished yet. */
	readonly candidates: Readonly<Record<string, Candidate>>;
	/**
	 * The club's head coach, once the user has changed its staff; `null` once
	 * they are sacked, as its AI holds the posts for good.
	 */
	readonly coach?: CoachPost | null | undefined;
	/**
	 * The games of a series not recorded yet, summed: they count in the
	 * competition of the `competition.seriesRecorded` that follows them (J2).
	 * Absent when there are none.
	 */
	readonly pending?: PendingGames | undefined;
	readonly ranking?: RankingContext | undefined;
	/** The week of the season the last fact kept is in (plan 22). */
	readonly week?: number | undefined;
	/** The manager's mail that may go on (plan 56). */
	readonly mail?: MailContext | undefined;
}

/** Whether a final decides the stage, and not a table. */
export const hasFinal = ({ play }: Pick<CreatedStage, "play">) =>
	play?.type === "singleElim" ||
	(play?.type === "doubleElim" && play.grandFinal !== null);

/** The splits of a competition; its last stage always gives a title. */
export const titleSplits = (stages: readonly CreatedStage[]): Split[] =>
	splitsOf({ stages }).map(([split = "", own]) => {
		const last = own.at(-1);
		const final = last !== undefined && hasFinal(last);
		const wins = final || last === stages.at(-1);
		return {
			split,
			stages: own.map(({ id }) => id),
			title: wins ? (last?.id ?? null) : null,
			final,
		};
	});

/** What the fold keeps of a season that opens: whose club, and its titles. */
export function startSeason(
	team: string,
	{ year, competitions }: SeasonCreated,
): ProjectionContext {
	const finals = Object.fromEntries(
		competitions.map(({ id, stages }) => [id, stages.at(-1)?.id ?? ""]),
	);
	return {
		team,
		year,
		day: 0,
		finals,
		splits: Object.fromEntries(
			competitions.map(({ id, stages }) => [id, titleSplits(stages)]),
		),
		candidates: {},
	};
}

/** The split a stage is of. */
export const splitOf = (
	{ splits }: Pick<ProjectionContext, "splits">,
	competition: string,
	stage: string,
) => splits[competition]?.find(({ stages }) => stages.includes(stage));

/** The title that a stage gives to `honour.team`, who finished it first. */
export function titleOf(
	{ day, candidates, ...state }: ProjectionContext,
	stage: string,
	honour: Omit<Honour, "mvp">,
): Title | undefined {
	const { competition, team } = honour;
	const split = splitOf(state, competition, stage);
	if (split?.title !== stage) return undefined;
	const last = candidates[competition];
	const final = last?.winner === team ? last : undefined;
	return {
		...honour,
		split: split.split,
		stage,
		day,
		runnerUp: final?.loser ?? null,
		score: final?.score ?? null,
		mvp: final?.mvp ?? null,
	};
}
