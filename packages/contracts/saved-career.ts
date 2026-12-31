import { z } from "zod";
import { savedDilemmas } from "./career/dilemmas";
import {
	aiManager,
	boardObjective,
	careerId,
	savedSearches,
	seasonRecordSchema,
	teamId,
} from "./career/index";
import { directorLimits, savedMarket } from "./career/market";
import { competitionId, offerId, offerKind, uint32 } from "./career/schemas";
import { careerPeople, outsideTopLeagues } from "./career-people";
import { seriesId, stageId } from "./competition/format";
import { competitionCommands } from "./competition/index";
import { aiContent, contentSet, matchContent } from "./draft/index";
import { PLAYER_ATTRIBUTES } from "./draft/player-attributes";
import { savedContracts } from "./finance";
import { playerId } from "./ids";
import { realHonours } from "./player-honours";
import { DEFAULT_PLAYER_PERSONALITY } from "./player-personalities";
import { previousSeason } from "./previous-season";
import {
	STAFF_YEAR_ATTRIBUTES,
	staffId,
	staffPositions,
	staffRole,
} from "./staff";

// What a career's file must hold before the core reads it (#966): its state as
// `saveCareer` writes it and the series records of its own rows. A file is the
// user's, so the host checks both whenever it opens or imports a career, once
// the migrations have brought it to this build's schema. The draft states and
// the stage graph inside the season are the core's own and are not described
// here; the core reads them as it wrote them.

const count = z.int().min(0);

/** A played series, as one row of the `series` table keeps it (#727). */
export const savedSeriesRecord = z.looseObject({
	id: seriesId,
	competition: competitionId,
	stage: stageId,
	day: count,
	teams: z.tuple([teamId, teamId]),
	score: z.tuple([count, count]),
	winner: teamId,
	seed: z.int(),
});
type SavedSeriesRecord = z.infer<typeof savedSeriesRecord>;

/** A career's own copy of its content set (#1165), as `SeasonContent` is. */
const savedContent = z.strictObject({
	season: z.int().exactOptional(),
	previousSeason: previousSeason.exactOptional(),
	/** A career saved before them has none and never gets them (plan 27, R3). */
	honours: realHonours.exactOptional(),
	/** Empty in a career saved before them, absent in the fictional content (plan 53, #1800). */
	people: careerPeople.exactOptional(),
	content: aiContent,
	match: matchContent,
	version: z.int(),
});
type SavedContent = z.infer<typeof savedContent>;

/**
 * The formats and teams of a season, as `season.create` takes them: the next
 * season is created from the closed one's (#1429), so they are checked when
 * the career is read, not at its final stop.
 */
const { competitions: savedFormats, teams: savedTeams } =
	competitionCommands.kinds["season.create"].shape;

/** The running season without its content, which the career keeps apart. */
const runningSeason = z.looseObject({
	year: z.int(),
	seed: z.int(),
	graph: z.looseObject({ teams: z.map(z.string(), savedTeams.element) }),
	content: z.null(),
	calendar: z.array(z.unknown()),
	formats: savedFormats,
	stages: z.map(z.string(), z.unknown()),
	outcomes: z.map(z.string(), z.unknown()),
	qualifications: z.map(z.string(), z.unknown()),
	playedDays: z.map(z.string(), count),
	/** The last day without series it rested on; absent before #1741. */
	reached: z.int().optional(),
	/** The ids of its series records, in the order they were played. */
	records: z.array(seriesId),
	humanTeam: teamId.optional(),
	pending: seriesId.optional(),
});

const verdict = z.union([
	z.strictObject({ objective: z.string(), met: z.boolean(), placement: count }),
	z.strictObject({
		objective: z.string(),
		met: z.boolean(),
		qualified: z.string().nullable(),
	}),
]);

const rating = z.int().min(0).max(100);
/**
 * A player since the career's second season (plan 16, §5): his attributes and
 * the hundredths not shown yet, in the order of `PLAYER_ATTRIBUTES`, and his
 * level in each season since his first preseason.
 */
const savedPlayerYears = z.tuple([
	playerId,
	z.array(rating).length(PLAYER_ATTRIBUTES.length),
	z.array(z.int().min(-99).max(99)).length(PLAYER_ATTRIBUTES.length),
	z.array(rating).min(1),
]);

/** A career's saved state (plan 13, P5), of the schema this build writes. */
const savedCareerState = z.strictObject({
	id: careerId,
	team: teamId,
	versions: z.strictObject({
		game: z.string().max(64),
		content: z.int(),
		sim: z.int().min(1),
		schema: z.int().min(1),
	}),
	set: contentSet,
	/** The seed the career was created with. */
	seed: uint32,
	/** What its years made of the players; empty until its second season. */
	development: z.array(savedPlayerYears),
	/** Absent before the first change in the staff (plan 29, §5). */
	staffDevelopment: z
		.array(
			z.strictObject({
				person: staffId,
				knownRole: staffRole.exactOptional(),
				attributes: z.partialRecord(z.enum(STAFF_YEAR_ATTRIBUTES), rating),
			}),
		)
		.exactOptional(),
	/** Whether the board can sack the user (plan 14 §6, D1). */
	sacking: z.boolean(),
	/** False in a career saved before the option, which can turn it on once. */
	sackingChosen: z.boolean(),
	objectives: z.array(boardObjective),
	verdicts: z.array(verdict),
	/** The seasons before this one, with what each objective gave (plan 14 §6). */
	history: z.array(
		z.strictObject({
			season: z.int(),
			objectives: z.array(z.strictObject({ id: z.string(), met: z.boolean() })),
			/** The board could not sack in it (D10); it does not count for the trust. */
			protected: z.boolean().optional(),
		}),
	),
	/** Set when the board sacked the user: they have no club to play with. */
	sacked: z
		.strictObject({
			season: z.int(),
			reason: z.enum(["grave", "repeated"]),
		})
		.nullable(),
	/** The offers of other clubs still open (plan 14 §6, O9). */
	offers: z.array(
		z.strictObject({
			offerId,
			team: teamId,
			expires: count,
			kind: offerKind,
		}),
	),
	/**
	 * The last closed seasons as the reputation reads them, oldest first
	 * (plan 14 §6, R1): the season in play is not one yet.
	 */
	records: z.array(seasonRecordSchema),
	/** The staff positions a manager set, by team (plan 29, #1438). */
	staffPositions: z.record(teamId, staffPositions),
	/**
	 * The AI managers (plan 52, #1758). A career saved before them has none:
	 * the core generates them from its seed when it reads it.
	 */
	managers: z
		.array(aiManager)
		.refine((managers) => {
			const teams = managers
				.map(({ team }) => team)
				.filter((team) => team !== null);
			return new Set(teams).size === teams.length;
		})
		.refine(
			(managers) =>
				new Set(managers.map(({ id }) => id)).size === managers.length,
		)
		.optional(),
	/**
	 * The contracts of players and staff (plan 30, #1613). A career saved
	 * before them has none: the core signs them when it reads it.
	 */
	contracts: savedContracts.optional(),
	/**
	 * The offers of the market and what it keeps of the players (plan 17,
	 * #1617). A career saved before them has none.
	 */
	market: savedMarket.optional(),
	searches: savedSearches.exactOptional(),
	/** Absent until the user gives the director an instruction (#1621). */
	directorLimits: directorLimits.exactOptional(),
	/** Absent until something of plan 55 happens in the career (#2087). */
	dilemmas: savedDilemmas.optional(),
	season: z.strictObject({
		season: runningSeason.optional(),
		human: z.unknown().optional(),
		dayLog: z
			.looseObject({
				day: count,
				log: z.looseObject({
					records: z.map(seriesId, savedSeriesRecord),
				}),
			})
			.optional(),
	}),
});
type SavedCareerState = z.infer<typeof savedCareerState>;
export type SavedPlayerYears = SavedCareerState["development"];
export type SavedStaffYears = NonNullable<SavedCareerState["staffDevelopment"]>;

/** A career's state and series records once read from their JSON. */
export interface ParsedCareer {
	readonly content: unknown;
	readonly state: unknown;
	/** Each row and its record; the check goes through them once, one by one. */
	readonly records: Iterable<readonly [row: string, record: unknown]>;
	/** The year of its first season, which only the facts tell. */
	readonly firstSeason?: number | undefined;
	/**
	 * The closed seasons whose rows this check already accepted as they are:
	 * `records` leaves them out (#1966).
	 */
	readonly checkedSeasons?: ReadonlySet<number> | undefined;
}

/** A career's state and series records that `checkSavedCareer` accepted. */
export interface CheckedCareer {
	readonly content: SavedContent;
	readonly state: SavedCareerState;
	readonly records: ReadonlyMap<string, SavedSeriesRecord>;
}

export const isSavedCareerState = (value: unknown): value is SavedCareerState =>
	savedCareerState.safeParse(value).success;

type ContentCopy = Omit<SavedContent, "content"> & {
	content: z.input<typeof aiContent>;
};

const isContent = (value: unknown): value is ContentCopy =>
	savedContent.safeParse(value).success;

const hasPersonalities = (copy: ContentCopy): copy is SavedContent =>
	copy.content.players.every((player) => player.personality !== undefined);

/** Keep the saved key order, including for copies from before plan 17. */
function withPersonalities(copy: ContentCopy): SavedContent {
	if (hasPersonalities(copy)) return copy;
	const players = copy.content.players.map((player) => {
		const { personality = DEFAULT_PLAYER_PERSONALITY } = player;
		return { ...player, personality };
	});
	return { ...copy, content: { ...copy.content, players } };
}

const isRecord = (value: unknown): value is SavedSeriesRecord =>
	savedSeriesRecord.safeParse(value).success;

/**
 * The row of a closed season's series: its year, written as `season.create`
 * takes it, then the series id (#1429).
 */
const ARCHIVED = /^([1-9]\d{3}):(.*)$/s;

/** The closed season whose series `row` is, or nothing for any other row. */
export const closedSeasonOf = (row: string) => {
	const year = ARCHIVED.exec(row)?.[1];
	return year === undefined ? undefined : Number(year);
};

/**
 * Version of what `checkSavedCareer` asks of a closed season's row. Raising it
 * makes every career check its closed seasons again, as a new schema or
 * `SIM_VERSION` already does: do it whenever
 * `savedSeriesRecord` or the reading of these rows changes (#1966).
 */
export const CLOSED_SEASON_CHECK = 1;

/**
 * Whether the years of the archived rows are the seasons a career closed:
 * every year from its `first` season to the one before the season in play, as
 * each closed season played series. Without the facts, `first` is the
 * earliest archived year.
 */
function closedSeasons(
	years: ReadonlySet<number>,
	year: number | undefined,
	first = Math.min(...years, year ?? 0),
) {
	if (year === undefined) return years.size === 0;
	if (years.size !== year - first) return false;
	for (let closed = first; closed < year; closed++)
		if (!years.has(closed)) return false;
	return true;
}

/**
 * Whether the state and the content copy agree on the people of the clubs: in
 * a season, every club's player has the attributes his contract is valued
 * from, and the saved contracts, if any, and years are of people of the copy.
 * Nobody of its clubs is outside them too (plan 53).
 */
function agreeOnPeople(
	{
		season: { season },
		contracts,
		development,
		staffDevelopment,
	}: SavedCareerState,
	copy: ContentCopy,
): boolean {
	const { content, match, people } = copy;
	if (people && !outsideTopLeagues(people, copy)) return false;
	const attributes = new Set(match.players.map(({ id }) => id));
	const clubs = season?.graph.teams;
	const valued = content.players.every(
		({ id, team }) => !clubs?.has(team) || attributes.has(id),
	);
	if (!valued || !development.every(([id]) => attributes.has(id))) return false;
	const staff = new Set(match.staff?.map(({ id }) => id));
	if (staffDevelopment?.some(({ person }) => !staff.has(person))) return false;
	if (!contracts) return true;
	const players = new Set(content.players.map(({ id }) => id));
	return (
		(contracts.length > 0 || !season) &&
		contracts.every((contract) =>
			"player" in contract
				? players.has(contract.player)
				: staff.has(contract.staff),
		)
	);
}

function agreeOnSearches(
	{ searches }: SavedCareerState,
	{ content, match }: ContentCopy,
) {
	if (!searches) return true;
	const staff = new Set(match.staff?.map(({ id }) => id));
	const players = new Set(content.players.map(({ id }) => id));
	return (
		searches.running.every(({ person }) => staff.has(person)) &&
		searches.lists.every(
			({ person, found }) =>
				staff.has(person) &&
				("limit" in found ||
					found.candidates.every((c) => players.has(c.player))),
		)
	);
}

/** Whether the market only names clubs of the season and people of the copy. */
function agreeOnMarket(
	{ season: { season }, market }: SavedCareerState,
	{ content, match }: ContentCopy,
): boolean {
	if (!market) return true;
	const clubs = season?.graph.teams;
	const players = new Set(content.players.map(({ id }) => id));
	const staff = new Set(match.staff?.map(({ id }) => id));
	return (
		market.negotiations.every(
			(offer) =>
				clubs?.has(offer.from) &&
				(offer.to === null || clubs.has(offer.to)) &&
				("player" in offer
					? players.has(offer.player)
					: staff.has(offer.staff)),
		) &&
		[
			...market.unsettled,
			...Object.keys(market.joined),
			...(market.requests ?? []).map(({ player }) => player),
			...(market.listed ?? []),
			...(market.extended ?? []),
			...Object.keys(market.treatment ?? {}),
		].every((id) => players.has(id))
	);
}

/**
 * The career if its state, content and records are what this build writes, every
 * series the season names has its own record and every open offer is of one of
 * its teams; otherwise nothing. The rows of
 * closed seasons, `<year>:<id>` of a year before the season in play, are
 * checked as well, but only the season in play's records are kept. It keeps
 * the values it was given, so their keys keep their order: a career read back
 * writes the same bytes.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function checkSavedCareer({
	content,
	state,
	records,
	firstSeason,
	checkedSeasons,
}: ParsedCareer): CheckedCareer | undefined {
	if (!isSavedCareerState(state)) return undefined;
	if (!isContent(content) || !agreeOnPeople(state, content)) return undefined;
	if (!agreeOnMarket(state, content)) return undefined;
	if (!agreeOnSearches(state, content)) return undefined;
	const year = state.season.season?.year;
	const teams = state.season.season?.graph.teams;
	if (!state.offers.every(({ team }) => teams?.has(team))) return undefined;
	const checked = new Map<string, SavedSeriesRecord>();
	const closed = new Set(checkedSeasons);
	for (const [row, record] of records) {
		const archived = /^\d/.test(row) ? ARCHIVED.exec(row) : null;
		if (/^\d/.test(row) && !archived) return undefined;
		const id = archived?.[2] ?? row;
		if (!isRecord(record) || record.id !== id) return undefined;
		if (archived) closed.add(Number(archived[1]));
		else checked.set(id, record);
	}
	if (!closedSeasons(closed, year, firstSeason)) return undefined;
	const named = state.season.season?.records ?? [];
	if (!named.every((id) => checked.has(id))) return undefined;
	return { content: withPersonalities(content), state, records: checked };
}
