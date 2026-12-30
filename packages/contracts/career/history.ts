import type { Role, SeriesSummary } from "../draft/index";
import type { AwardKind, PastHonours, PastResult } from "../player-honours";

// The history of a career (plan 27, §3.5; #1722): who won each split of each
// year, and the years of a player and of a club. Every split won is a title.
// The years before the career's first season are the real ones: of them only
// the titles and the finals are known, and what is not is `null`.

/** Someone by the name to show, who may have left the career's content. */
export interface HistoryPerson {
	/** `null` for a coach of whom only the name is kept. */
	readonly id: string | null;
	readonly handle: string;
}

/** A club by its name of that time, or its id in the career, and today's id. */
export type HistoryClub = Pick<PastResult, "team" | "club">;

/** A place, or the ones shared by who was knocked out at the same point. */
export interface HistoryPlace {
	readonly from: number;
	readonly to: number;
}

/** A split, or a whole competition without them, and who won it. */
export interface HistoryTitle
	extends Pick<PastResult, "year" | "event" | "tournament" | "competition"> {
	/**
	 * `null` in a competition without splits and in the real years, whose
	 * `competition` names it: `LCK 2019 Summer`.
	 */
	readonly split: string | null;
	/** `null` for a split that gives no title, as LCK's Road to MSI. */
	readonly champion: HistoryClub | null;
	/** `null` if a table decided it. */
	readonly runnerUp: HistoryClub | null;
	/** Of its final, the champion's games first. */
	readonly score: readonly [number, number] | null;
}

/** A competition of the season in play that has not ended. */
export interface HistoryInPlay
	extends Pick<PastResult, "event" | "tournament"> {
	/** The season day of its first series. */
	readonly startDay: number;
	/** The splits still to end, in their order; empty without splits. */
	readonly splits: readonly string[];
}

/** `career.titles`: every split won since the first real year, oldest first. */
export interface CareerTitles {
	/** The career's first season: everything before it is real. */
	readonly firstSeason: number;
	/** The season in play. */
	readonly season: number;
	readonly titles: readonly HistoryTitle[];
	readonly inPlay: readonly HistoryInPlay[];
}

/** One of the champion's squad; the figures are those of the split. */
export interface HistoryPlayer extends HistoryPerson {
	readonly id: string;
	readonly role: Role | null;
	/** Of a real year, those of its titles and lost finals. */
	readonly games: number | null;
	/** Times the best of a game; `null` in the real years. */
	readonly best: number | null;
}

/** The best of a split and why (plan 27, A2). */
export interface HistoryMvp extends HistoryPerson {
	readonly id: string;
	readonly team: string;
	readonly place: HistoryPlace | null;
	readonly games: number;
	readonly wins: number;
	readonly best: number;
	/** Mean rating in tenths. */
	readonly rating: number;
	readonly kills: number;
	readonly deaths: number;
	readonly assists: number;
}

/** The best of a final; of a real one only who. */
export interface HistoryFinalMvp extends HistoryPerson {
	readonly id: string;
	readonly line: SeriesSummary["mvp"];
}

/** `career.history`: a split of the year that has ended. */
export interface HistorySplit extends HistoryTitle {
	/** To open it with its `season`; `null` if a table decided or it is real. */
	readonly final: {
		readonly series: string;
		readonly stage: string;
		readonly day: number;
	} | null;
	/** Who played the final, by role; in the real years, the starters of its last phase. */
	readonly lineup: readonly HistoryPlayer[];
	/** Who played games of the split and not its final: they won it too (D1). */
	readonly others: readonly HistoryPlayer[];
	/** In the squad on the day of the final, without a game in the split. */
	readonly substitutes: readonly HistoryPerson[];
	readonly coach: HistoryPerson | null;
	readonly mvp: HistoryMvp | null;
	readonly finalMvp: HistoryFinalMvp | null;
	/** Of the split alone; empty in the real years. */
	readonly places: readonly ({ readonly team: string } & HistoryPlace)[];
}

/** One of an ideal team; the figures in tenths (plan 27, A5). */
export interface HistoryAllPro extends HistoryPerson {
	readonly id: string;
	readonly role: Role;
	/** The club he played the most games for. */
	readonly team: string;
	readonly games: number;
	readonly best: number;
	readonly rating: number;
	/** For the places of his clubs. */
	readonly bonus: number;
	readonly score: number;
}

export interface CareerHistory {
	readonly year: number;
	/** Before the career: only titles and finals are known, and who played them. */
	readonly real: boolean;
	readonly splits: readonly HistorySplit[];
	/** Each league that ended: its first, second and third team. */
	readonly allPro: readonly {
		readonly league: string;
		readonly teams: readonly (readonly HistoryAllPro[])[];
	}[];
	readonly inPlay: readonly HistoryInPlay[];
}

/** A title or a lost final, with its split and who was on the other side. */
export interface HistoryResult extends PastResult {
	readonly split: string | null;
	readonly rival: HistoryClub | null;
}

/** `career.teamHistory`: a club, year by year. */
export interface CareerTeamHistory {
	readonly team: string;
	/** From the first year with anything known to the season in play. */
	readonly years: readonly {
		readonly year: number;
		readonly real: boolean;
		/** In its league, over the whole year; `null` until a stage ends. */
		readonly place: HistoryPlace | null;
		readonly titles: readonly HistoryResult[];
		readonly lostFinals: readonly HistoryResult[];
		readonly coach: HistoryPerson | null;
		/**
		 * The one with the most games in each role; in the real years, of the
		 * competitions whose final it won or lost.
		 */
		readonly five: readonly HistoryPlayer[];
	}[];
	/** Its years with something won, the best first. */
	readonly best: readonly number[];
}

/** Years, both included. */
interface HistorySpan {
	readonly from: number;
	readonly to: number;
}

type HistoryAward = PastHonours["awards"][number] & {
	/** Today's id of the competition, as in a title. */
	readonly tournament: string;
	readonly split: string | null;
	readonly award: AwardKind;
};

/** `career.playerCareer`: a player, year by year. */
export interface CareerPlayerCareer {
	readonly player: HistoryPerson & { readonly id: string };
	/** As in `CareerTitles`; `null` outside of a career, where all is real. */
	readonly firstSeason: number | null;
	/** The years anything is known of, oldest first: not one without games. */
	readonly years: readonly {
		readonly year: number;
		readonly real: boolean;
		/**
		 * By games, and in the season in play the one he is in, even without
		 * games; in the real years, the ones known by what he won.
		 */
		readonly clubs: readonly HistoryClub[];
		/** Of the first club in its league. */
		readonly place: HistoryPlace | null;
		/** `null` in the real years. */
		readonly games: number | null;
		/** Mean rating in tenths; `null` without games. */
		readonly rating: number | null;
		readonly titles: readonly HistoryResult[];
		readonly lostFinals: readonly HistoryResult[];
		readonly awards: readonly HistoryAward[];
		/** Of the first club: who played most in each of the other roles. */
		readonly mates: readonly HistoryPlayer[];
		readonly coach: HistoryPerson | null;
	}[];
	/** His clubs in a row, the oldest first. */
	readonly spans: readonly (HistoryClub & HistorySpan)[];
	/** Of the career; the real games are not kept. */
	readonly totals: Readonly<
		Record<"games" | "wins" | "kills" | "deaths" | "assists" | "best", number>
	>;
	/** The year he retired in, if he did. */
	readonly retired: number | null;
}
