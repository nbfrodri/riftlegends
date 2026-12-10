import { z } from "zod";
import { boardObjective, careerId } from "./career/index";
import { aiContent, contentSet, matchContent } from "./draft/index";
import { competitionId, teamId } from "./ids";

// What a career's file must hold before the core reads it (#966): its state as
// `saveCareer` writes it and the series records of its own rows. A file is the
// user's, so the host checks both whenever it opens or imports a career, once
// the migrations have brought it to this build's schema. The draft states and
// the stage graph inside the season are the core's own and are not described
// here; the core reads them as it wrote them.

const count = z.int().min(0);
// Wider than the command ids (D4 of plan 43, #1359): same brands, own limits.
const seriesId = z.string().min(1).max(256).brand<"SeriesId">();

/** A played series, as one row of the `series` table keeps it (#727). */
const savedSeriesRecord = z.looseObject({
	id: seriesId,
	competition: competitionId,
	stage: z.string().min(1).max(256).brand<"StageId">(),
	day: count,
	teams: z.tuple([teamId, teamId]),
	score: z.tuple([count, count]),
	winner: teamId,
	seed: z.int(),
});
type SavedSeriesRecord = z.infer<typeof savedSeriesRecord>;
type SeriesId = SavedSeriesRecord["id"];

/** A career's own copy of its content set (#1165), as `SeasonContent` is. */
const savedContent = z.strictObject({
	season: z.int().exactOptional(),
	content: aiContent,
	match: matchContent,
	version: z.int(),
});
type SavedContent = z.infer<typeof savedContent>;

/** The running season without its content, which the career keeps apart. */
const runningSeason = z.looseObject({
	year: z.int(),
	seed: z.int(),
	graph: z.looseObject({}),
	content: z.null(),
	calendar: z.array(z.unknown()),
	formats: z.array(z.unknown()),
	stages: z.map(z.string(), z.unknown()),
	outcomes: z.map(z.string(), z.unknown()),
	qualifications: z.map(z.string(), z.unknown()),
	playedDays: z.map(z.string(), count),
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

/** A career's state and series records once read from their JSON. */
export interface ParsedCareer {
	readonly content: unknown;
	readonly state: unknown;
	readonly records: ReadonlyMap<string, unknown>;
}

/** A career's state and series records that `checkSavedCareer` accepted. */
export interface CheckedCareer {
	readonly content: SavedContent;
	readonly state: SavedCareerState;
	readonly records: ReadonlyMap<SeriesId, SavedSeriesRecord>;
}

const isState = (value: unknown): value is SavedCareerState =>
	savedCareerState.safeParse(value).success;

const isContent = (value: unknown): value is SavedContent =>
	savedContent.safeParse(value).success;

const isRecord = (value: unknown): value is SavedSeriesRecord =>
	savedSeriesRecord.safeParse(value).success;

/**
 * The career if its state, content and records are what this build writes, and every
 * series the season names has its own record; otherwise nothing. It keeps the
 * values it was given, so their keys keep their order: a career read back
 * writes the same bytes.
 */
export function checkSavedCareer({
	content,
	state,
	records,
}: ParsedCareer): CheckedCareer | undefined {
	if (!isState(state)) return undefined;
	if (!isContent(content)) return undefined;
	const checked = new Map<SeriesId, SavedSeriesRecord>();
	for (const [id, record] of records) {
		if (!isRecord(record) || record.id !== id) return undefined;
		checked.set(record.id, record);
	}
	const named = state.season.season?.records ?? [];
	if (!named.every((id) => checked.has(id))) return undefined;
	return { content, state, records: checked };
}
