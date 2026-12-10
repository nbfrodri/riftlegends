import { describe, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import type {
	CompetitionId,
	PlayerId,
	SeriesId,
	StageId,
	TeamId,
} from "../ids";
import type {
	CheckedCareer,
	careerCommands,
	careerSessionQueries,
} from "../index";

// Plan 43, step 2 (#1350): what a career reads from its file and what its
// commands bring in come out of `parse` with the brand of their kind (T8).
// The views follow with their producers (step 3, #1351).

type Record =
	CheckedCareer["records"] extends ReadonlyMap<infer K, infer V>
		? { key: K; value: V }
		: never;
type Params<C extends { kinds: object }, K extends keyof C["kinds"]> = z.output<
	C["kinds"][K] & z.ZodType
>;
type InParams<
	C extends { kinds: object },
	K extends keyof C["kinds"],
> = z.input<C["kinds"][K] & z.ZodType>;

describe("a saved career's ids (T8)", () => {
	it("brands the team, the series and their competition and stage", () => {
		expectTypeOf<CheckedCareer["state"]["team"]>().toEqualTypeOf<TeamId>();
		expectTypeOf<Record["key"]>().toEqualTypeOf<SeriesId>();
		expectTypeOf<Record["value"]["id"]>().toEqualTypeOf<SeriesId>();
		expectTypeOf<
			Record["value"]["competition"]
		>().toEqualTypeOf<CompetitionId>();
		expectTypeOf<Record["value"]["stage"]>().toEqualTypeOf<StageId>();
		expectTypeOf<Record["value"]["teams"]>().toEqualTypeOf<[TeamId, TeamId]>();
		expectTypeOf<Record["value"]["winner"]>().toEqualTypeOf<TeamId>();
	});
});

describe("career commands' ids (T1, T8)", () => {
	it("brands the team of a new career and the head-to-head rival", () => {
		type Create = Params<typeof careerCommands, "career.create">;
		type HeadToHead = Params<typeof careerSessionQueries, "career.headToHead">;
		expectTypeOf<Create["team"]>().toEqualTypeOf<TeamId>();
		expectTypeOf<HeadToHead["opponent"]>().toEqualTypeOf<TeamId>();
	});

	it("asks the player records by player id, not by team id", () => {
		type Records = Params<typeof careerSessionQueries, "career.playerRecords">;
		expectTypeOf<Records["players"]>().toEqualTypeOf<PlayerId[]>();
	});

	it("still takes plain strings in", () => {
		type Create = InParams<typeof careerCommands, "career.create">;
		expectTypeOf<Create["team"]>().toEqualTypeOf<string>();
	});
});
