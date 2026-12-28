import type { z } from "zod";
import type {
	CareerHistory,
	CareerPlayerCareer,
	CareerTeamHistory,
	CareerTitles,
} from "./career/history";
import type {
	CareerClubFans,
	CareerCopyStatus,
	CareerFinances,
	CareerHeadToHead,
	CareerManager,
	CareerManagerNews,
	CareerNews,
	CareerNewsSeason,
	CareerOffers,
	CareerOverview,
	CareerPlayerRecords,
	CareerRanking,
	CareerSoloq,
	CareerTeamRanking,
	CareerTeams,
	CareerTrajectory,
	KeptMail,
	MarketAppraisal,
	MarketClosed,
	MarketMoves,
	MarketNegotiations,
	MarketOpening,
	MarketOpinions,
	MarketOutlook,
	MarketOverview,
	MarketPlayers,
	MarketQuote,
	MarketStaff,
	WaitingMail,
} from "./career/index";
import type {
	BracketView,
	competitionCommands,
	competitionViews,
	DrawView,
	PickRecordsView,
	ScheduleView,
	StandingsView,
	TournamentPresetView,
} from "./competition/index";
import type { ContentDatabase } from "./draft/database";
import type {
	ChampionCardView,
	DraftAdvice,
	DraftView,
	MatchPlan,
	MatchView,
	SeriesOptions,
	SeriesSummary,
} from "./draft/index";
import type { PayloadOf } from "./envelope";
import type { CoreError } from "./errors";
import type { OddsView } from "./odds";
import type { CareerPlayerHonours } from "./player-honours";
import type { SeasonStats, StatLeaders } from "./stats-views";

type SeasonCreate = PayloadOf<
	(typeof competitionCommands)["kinds"],
	"season.create"
>;

/**
 * What each query answers (plan 13, decision 4). The core is trusted, so the
 * views are only checked by the compiler, never with Zod at runtime. A kind
 * that two catalogs share answers the same view in both.
 */
export interface QueryViews {
	"debug.count": { count: number };
	"odds.view": OddsView | null;

	"draft.view": DraftView | null;
	"draft.advice": DraftAdvice;
	"draft.champion": ChampionCardView | null;
	"match.preview": MatchPreview | null;
	"match.plan": MatchPlan;
	"match.view": MatchView;
	"series.summary": SeriesSummary;
	"series.options": SeriesOptions;
	"content.database": ContentDatabase;
	"content.previousStats": SeasonStats;
	"content.previousLeaders": StatLeaders;

	/** `null` until the stage knows its teams. */
	"competition.standings": StandingsView | null;
	"competition.destinations": StandingsView["destinations"];
	"competition.bracket": BracketView | null;
	"competition.draw": DrawView;
	"competition.schedule": ScheduleView;
	"competition.pickRecords": PickRecordsView;
	/** The `competition.qualified` facts of the season, without position. */
	"competition.qualified": readonly ({ readonly type: string } & Record<
		string,
		unknown
	>)[];
	"season.overview": z.infer<typeof competitionViews.overview>;
	"season.seriesSummary": SeriesSummary;
	"season.matchView": MatchView;
	/** `null` when the user has no series in play. */
	"season.seriesInPlay": {
		readonly series: string;
		readonly facts: readonly ({ readonly type: string } & Record<
			string,
			unknown
		>)[];
	} | null;
	/** A `season.create` body without its seed. */
	"season.exhibition": Omit<SeasonCreate, "seed">;
	"team.profile": z.infer<typeof competitionViews.teamProfile>;
	"tournament.preset": TournamentPresetView;
	/** The error `tournament.create` would answer, or `null`. */
	"tournament.check": { error: CoreError | null };

	/** `null` before `career.create`. */
	"career.overview": CareerOverview | null;
	"career.offers": CareerOffers;
	/** Empty before `career.create`. */
	"career.waitingMail": WaitingMail;
	/** `null` before `career.create` and for a user without a club. */
	"career.finances": CareerFinances | null;
	/** `null` before `career.create` and for a club out of the leagues. */
	"career.clubFans": CareerClubFans | null;
	"career.soloq": CareerSoloq | null;
	/** `null` before `career.create` and for a user without a club. */
	"market.overview": MarketOverview | null;
	/** Empty before `career.create`. */
	"market.players": MarketPlayers;
	"market.staff": MarketStaff;
	/** `null` before `career.create` and for someone the season does not play. */
	"market.appraisal": MarketAppraisal | null;
	/** `null` for the same, and for a user without a club. */
	"market.outlook": MarketOutlook | null;
	/** `null` for the same as `market.outlook`. */
	"market.opinions": MarketOpinions | null;
	/** `null` with no offer to make for him. */
	"market.opening": MarketOpening | null;
	"market.quote": MarketQuote;
	/** `null` before `career.create` and for a user without a club. */
	"market.negotiations": MarketNegotiations | null;
	/** `null` before `career.create` and for a user without a club. */
	"market.closed": MarketClosed | null;
	/** `null` before `career.create`. */
	"market.moves": MarketMoves | null;
	"career.teams": CareerTeams;
	/** `null` before `career.create`. */
	"career.headToHead": CareerHeadToHead | null;
	/** `null` before `career.create`. */
	"career.playerRecords": CareerPlayerRecords | null;
	/** `null` before `career.create`. */
	"career.playerHonours": CareerPlayerHonours | null;
	/** `null` before `career.create`, as the rest of the history. */
	"career.titles": CareerTitles | null;
	"career.history": CareerHistory | null;
	/** Without a career, the player's real honours. */
	"career.playerCareer": CareerPlayerCareer;
	"career.teamHistory": CareerTeamHistory | null;
	/** `null` for a club without a manager, or one that retired. */
	"career.manager": CareerManager | null;
	"career.managerNews": CareerManagerNews;
	/** `null` before `career.create`, before a week is over or for another. */
	"career.news": CareerNews | null;
	/** `null` before `career.create` and for a season it has not played. */
	"career.newsSeason": CareerNewsSeason | null;
	/** Answered by the host, from the career's file; `null` without a career. */
	"career.keptMail": KeptMail | null;
	/** `null` before `career.create`, or for a manager that retired. */
	"career.trajectory": CareerTrajectory | null;
	"career.ranking": CareerRanking | null;
	/** Also null for a team outside the career. */
	"career.teamRanking": CareerTeamRanking | null;
	/** Nothing being written nor failed before `career.create`. */
	"career.copyStatus": CareerCopyStatus;
	/** `null` before `career.create`. */
	"career.stats": SeasonStats | null;
	/** `null` before `career.create`. */
	"career.leaders": StatLeaders | null;
}

export interface PreviewScore {
	total: number;
	causes: { key: string; points: number }[];
}

export interface PreviewTeam {
	name: string;
	experience: { best: string; worst: string };
	resilience: { best: string; worst: string } | null;
}

export interface MatchPreview {
	stage: "regular" | "playoffs" | "final" | "international";
	teams: [PreviewTeam, PreviewTeam];
	coach: import("./draft/match").MatchContent["teams"][number]["coach"];
	blueSide: number;
	adaptation: { rating: number; contest: string | null } | null;
	rows: {
		group: "phases" | "contests";
		part: string;
		own: PreviewScore;
		rival: PreviewScore;
	}[];
}
