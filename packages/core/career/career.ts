import {
	type AiManager,
	type BoardObjective,
	type ContentSet,
	competitionCommands,
	type DirectorLimits,
	type ObjectiveChange,
	type PlayerContract,
	type SavedMarket,
	type SavedSearches,
	type StaffContract,
	type StaffPositions,
} from "@rift-legends/contracts";
import { seasonBody } from "../competition/exhibition";
import {
	createSeason,
	type SeasonContent,
	type SeasonSession,
	seasonStateWith,
} from "../competition/handlers";
import { initialSeries } from "../draft/series";
import type { SeasonFinances } from "../finance/season-finances";
import { type MetaState, patchZero } from "../meta/power";
import type { Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import { SIM_VERSION } from "../version";
import { type AiBoard, reviewAiBoards } from "./ai-boards";
import type { CareerReads } from "./career-past";
import type { Situation } from "./dilemmas/shape";
import { type DilemmaState, NO_DILEMMAS } from "./dilemmas/state";
import { initialManagers } from "./managers";
import { NO_MARKET } from "./market-empty";
import { boardObjectives, type ObjectiveVerdict } from "./objectives";
import type { OpenOffer } from "./offers";
import { openingMoney } from "./opening-money";
import type { PlayersYears } from "./player-years";
import type { SeasonRecord } from "./reputation";
import type { ClubMoves } from "./residency";
import type { SackingReason, SeasonResult } from "./sacking";
import { staffPromotions } from "./staff";
import { type Tenures, tenuresOf } from "./staff-tenure";
import { NOT_WAITING } from "./waiting";

// The career module (plan 13, P1): one state and one position that compose the
// season, and in Phase 6 the market, the staff and the finances.

/** What the host gives a career before it exists. */
export interface CareerSetup extends CareerReads {
	/** The id `career.create` gives the career; the host makes it (P9). */
	readonly id: string;
	/** Version of the app, for `career.created`. */
	readonly gameVersion: string;
	/** Version of the career's tables, for `career.created`. */
	readonly schemaVersion: number;
	/** The packaged content sets, loaded when a career copies one. */
	readonly content: Readonly<Record<ContentSet, () => SeasonContent>>;
	/**
	 * The decisions the career can ask for (plan 55). Without them it asks for
	 * none: the first ones come once their promises are settled (#2089).
	 */
	readonly dilemmas?: readonly Situation[];
}

/**
 * The versions `career.created` recorded, but `sim`: the rules the career
 * follows now, which `career.upgraded` changes (P8).
 */
interface CareerVersions {
	readonly game: string;
	readonly content: number;
	readonly sim: number;
	readonly schema: number;
}

export interface Career {
	/** Names the career's file. */
	readonly id: string;
	readonly team: string;
	readonly versions: CareerVersions;
	/** The set the career copied, and its copy: later loads never change it. */
	readonly set: ContentSet;
	readonly content: SeasonContent;
	/** The seed it was created with; each season draws from one of its own. */
	readonly seed: number;
	/** What the years made of its players (plan 16, §5). */
	readonly development: PlayersYears;
	/** Whether boards can sack managers: fixed, but for `enableSacking` (plan 14 §6). */
	readonly sacking: boolean;
	/**
	 * Whether the user chose `sacking` when creating the career. A career saved
	 * before the option has not, and can turn it on once.
	 */
	readonly sackingChosen: boolean;
	readonly season: SeasonSession;
	/** The board's objectives for the season (plan 14, O1). */
	readonly objectives: readonly BoardObjective[];
	/**
	 * What decisions changed in the objectives of any club, last season and this
	 * one (plan 55, B1). It comes from the facts, never from the save.
	 */
	readonly objectiveChanges: readonly ObjectiveChange[];
	/** The first season whose boards ask by place (#2236); none, if not yet. */
	readonly askedByPlaceSince?: number;
	/** The board's verdicts, in the order they came (plan 14, O3). */
	readonly verdicts: readonly ObjectiveVerdict[];
	/** The earlier seasons' verdicts, oldest first; the offseason fills it (plan 14 §6). */
	readonly history: readonly SeasonResult[];
	/** Set once the board sacked the user: no club to play with (D8). */
	readonly sacked: {
		readonly season: number;
		readonly reason: SackingReason;
	} | null;
	/**
	 * The season day a sacked user's wait for offers started (W1), and why the
	 * career is over (W3). Both come from the facts, never from the save.
	 */
	readonly waitingSince: number | null;
	readonly ended: "unemployed" | null;
	/** The offers of other clubs still open (plan 14 §6, O9). */
	readonly offers: readonly OpenOffer[];
	/**
	 * The last closed seasons as the reputation reads them (R1), oldest first.
	 * The reputation is not saved: it is worked out of them (R3).
	 */
	readonly records: readonly SeasonRecord[];
	/**
	 * The staff positions a manager set, by team (plan 29, #1600); any other
	 * team holds the ones its AI gives it, which are not saved.
	 */
	readonly staffPositions: Readonly<Record<string, StaffPositions>>;
	/**
	 * One manager per AI club at creation, generated from the season's seed.
	 * Those without a club wait in the catalog for one until they retire
	 * (plan 52, §4.5).
	 */
	readonly managers: readonly AiManager[];
	/**
	 * The contracts of everyone in a club (plan 30, #1613), as they were
	 * signed. Whoever has none is in no club.
	 */
	readonly contracts: readonly (PlayerContract | StaffContract)[];
	/**
	 * How long the staff has been where it is, and in which posts: the fold of
	 * its facts, never written to the save (#1941).
	 */
	readonly tenures: Tenures;
	readonly clubMoves: ClubMoves;
	/** The offers and requests under way and what refusing one left (plan 17). */
	readonly market: Required<SavedMarket>;
	readonly searches?: SavedSearches;
	/** What the director can agree; absent until the user says it (#1621). */
	readonly directorLimits?: DirectorLimits;
	/** What it asks its manager for, and what they have pending (plan 55). */
	readonly dilemmas: DilemmaState;
	/**
	 * The true power of the champions (plan 18). In patch 0 it comes from the
	 * content copy, so it is not saved; the first patch (#999) will save it.
	 */
	readonly meta: MetaState;
	/** Derived from competition results, never written to the save. */
	readonly aiBoards: ReadonlyMap<string, AiBoard>;
	/**
	 * The money of every club this season (plan 30, #1612): the fold of its
	 * facts, never written to the save.
	 */
	readonly finances: SeasonFinances | null;
	/** Of the setup, for whatever values a player; never written to the save. */
	readonly recordRows: CareerSetup["recordRows"];
}

export interface CareerState {
	readonly setup: CareerSetup;
	/** Absent until `career.create`. */
	readonly career?: Career;
}

export const careerStateWith = (setup: CareerSetup): CareerState => ({
	setup,
});

/**
 * A season session that only knows the career's copy: the season reads it,
 * and so do `series.options`, `content.database` and `draft.champion`.
 */
export const seasonOf = (
	set: ContentSet,
	content: SeasonContent,
): SeasonSession =>
	seasonStateWith(() => [content], {
		...initialSeries,
		content: content.content,
		match: content.match,
		library: { [set]: () => content },
	});

/**
 * The `career.create` command (plan 13, C1): copies the content set, creates
 * the season of its formats with `team` as the user's, and emits
 * `career.created` before the season's facts and the board's objectives
 * after them, then the AI's promotions to head coach (plan 29, P8), in one
 * block.
 */
export function createCareer(
	state: CareerState,
	{
		team,
		content: set,
		seed,
		sacking,
	}: { team: string; content: ContentSet; seed: number; sacking: boolean },
): Outcome<CareerState> {
	if (state.career) return reject("wrong-action");
	const content = state.setup.content[set]();
	const body = seasonBody(set, content);
	if (!body.teams.some(({ id }) => id === team))
		return reject("invalid-format", { path: "team" });
	// Parsed as the exhibition's body is, so both seasons start alike (C3).
	const payload = competitionCommands.kinds["season.create"].parse({
		...body,
		seed,
		humanTeam: team,
	});
	const created = createSeason(seasonOf(set, content), payload);
	if (!created.ok) return created;
	const board = boardObjectives(payload, team);
	const opened = created.state.season;
	const managers = opened ? initialManagers(opened, content, team) : [];
	const money = opened
		? openingMoney(opened, set)
		: { finances: null, contracts: [], facts: [] };
	const asked = { objectiveChanges: [], askedByPlaceSince: payload.year };
	const promotions = staffPromotions(content);
	const versions = {
		game: state.setup.gameVersion,
		content: content.version,
		sim: SIM_VERSION,
		schema: state.setup.schemaVersion,
	};
	return {
		ok: true,
		state: {
			...state,
			career: {
				id: state.setup.id,
				team,
				versions,
				set,
				content,
				seed,
				development: new Map(),
				sacking,
				sackingChosen: true,
				season: created.state,
				objectives: board.objectives,
				...asked,
				verdicts: [],
				history: [],
				sacked: null,
				...NOT_WAITING,
				offers: [],
				records: [],
				staffPositions: {},
				managers,
				contracts: money.contracts,
				tenures: tenuresOf(
					promotions.map((fact) => ({ year: payload.year, fact })),
				),
				clubMoves: new Map(),
				market: NO_MARKET,
				dilemmas: NO_DILEMMAS,
				meta: patchZero(content.content.champions),
				aiBoards: reviewAiBoards(opened, {
					team,
					sacked: null,
					managers,
					sacking,
					finances: money.finances,
					...asked,
				}),
				finances: money.finances,
				recordRows: state.setup.recordRows,
			},
		},
		facts: [
			{
				type: "career.created",
				id: state.setup.id,
				team,
				content: set,
				seed,
				sacking,
				gameVersion: versions.game,
				contentVersion: versions.content,
				simVersion: versions.sim,
				schemaVersion: versions.schema,
			},
			...created.facts,
			...money.facts,
			{ type: "career.objectivesSet", ...board },
			...promotions,
		],
	};
}
