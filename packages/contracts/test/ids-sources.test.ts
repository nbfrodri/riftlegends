import { describe, expectTypeOf, it } from "vitest";
import type {
	CareerPlayerRecords,
	CareerTeams,
	CareerTrajectory,
	CheckedCareer,
} from "../index";
import type {
	ChampionId,
	CompetitionId,
	PlayerId,
	SeriesId,
	StageId,
	TeamId,
} from "../ids";

// Plan 43, step 2 (#1350): what a career reads from its file and what its
// views carry come out of `parse` with the brand of their kind (T8).

type Stint = CareerTrajectory["stints"][number];
type Record =
	CheckedCareer["records"] extends ReadonlyMap<infer K, infer V>
		? { key: K; value: V }
		: never;

describe("a saved career's ids (T8)", () => {
	it("brands the team, the series and their competition and stage", () => {
		expectTypeOf<CheckedCareer["state"]["team"]>().toEqualTypeOf<TeamId>();
		expectTypeOf<Record["key"]>().toEqualTypeOf<SeriesId>();
		expectTypeOf<Record["value"]["id"]>().toEqualTypeOf<SeriesId>();
		expectTypeOf<
			Record["value"]["competition"]
		>().toEqualTypeOf<CompetitionId>();
		expectTypeOf<Record["value"]["stage"]>().toEqualTypeOf<StageId>();
		expectTypeOf<Record["value"]["winner"]>().toEqualTypeOf<TeamId>();
	});
});

describe("career views' ids (T1, T8)", () => {
	it("gives each field the id of its own kind", () => {
		type Row = CareerPlayerRecords[number];
		expectTypeOf<Row["player"]>().toEqualTypeOf<PlayerId>();
		expectTypeOf<Row["champion"]>().toEqualTypeOf<ChampionId>();
		expectTypeOf<Stint["team"]>().toEqualTypeOf<TeamId>();
		type Result = Stint["results"][number];
		expectTypeOf<Result["competition"]>().toEqualTypeOf<CompetitionId>();
		expectTypeOf<Result["stage"]>().toEqualTypeOf<StageId>();
		expectTypeOf<Stint["trophies"][number]>().toEqualTypeOf<CompetitionId>();
	});

	it("keeps a team's short name a plain string, not an id", () => {
		type Team = CareerTeams["leagues"][number]["teams"][number];
		expectTypeOf<Team["id"]>().toEqualTypeOf<TeamId>();
		expectTypeOf<Team["short"]>().toEqualTypeOf<string | undefined>();
	});
});
