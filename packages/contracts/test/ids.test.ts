import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import type { Brand } from "../brand";
import {
	type ChampionId,
	type CompetitionId,
	championId,
	competitionId,
	type PlayerId,
	playerId,
	type SeriesId,
	type StageId,
	type StaffId,
	seriesId,
	stageId,
	staffId,
	type TeamId,
	teamId,
} from "../ids";

// Plan 43 (#1291): an id of one kind where another goes does not compile. The
// `@ts-expect-error` lines are checked by `tsc -b`: one that no longer errors
// fails the type check.

/** Each schema with its longest id: a series names its competition, stage and fixture. */
const schemas = {
	team: [teamId, 64],
	player: [playerId, 64],
	champion: [championId, 64],
	competition: [competitionId, 64],
	stage: [stageId, 64],
	series: [seriesId, 256],
	staff: [staffId, 64],
} as const;

const takesTeam = (team: TeamId) => team;
const takesPlayer = (player: PlayerId) => player;
const takesString = (id: string) => id;

describe("id schemas (T8)", () => {
	it.each(Object.entries(schemas))(
		"%s keeps the value and its limits",
		(_, [schema, longest]) => {
			expect(schema.parse("T1")).toBe("T1");
			expect(schema.parse("x".repeat(longest))).toHaveLength(longest);
			expect(schema.safeParse("").success).toBe(false);
			expect(schema.safeParse("x".repeat(longest + 1)).success).toBe(false);
		},
	);

	it("brands what parse gives and takes a plain string in", () => {
		expectTypeOf<z.output<typeof teamId>>().toEqualTypeOf<TeamId>();
		expectTypeOf<z.input<typeof teamId>>().toEqualTypeOf<string>();
		expectTypeOf(playerId.parse("Faker")).toEqualTypeOf<PlayerId>();
	});
});

describe("each id is its own type (T1)", () => {
	it("tells every pair apart", () => {
		expectTypeOf<TeamId>().not.toEqualTypeOf<PlayerId>();
		expectTypeOf<TeamId>().not.toExtend<PlayerId>();
		expectTypeOf<TeamId>().not.toExtend<ChampionId>();
		expectTypeOf<PlayerId>().not.toExtend<ChampionId>();
		expectTypeOf<CompetitionId>().not.toExtend<StageId>();
		expectTypeOf<StageId>().not.toExtend<CompetitionId>();
		expectTypeOf<SeriesId>().not.toExtend<CompetitionId>();
		expectTypeOf<SeriesId>().not.toExtend<TeamId>();
		expectTypeOf<StaffId>().not.toExtend<PlayerId>();
		expectTypeOf<PlayerId>().not.toExtend<StaffId>();
	});

	it("rejects one kind where another goes", () => {
		const player = playerId.parse("Faker");
		const team = teamId.parse("T1");
		// @ts-expect-error a player id is not a team id
		takesTeam(player);
		// @ts-expect-error a team id is not a player id
		takesPlayer(team);
		// @ts-expect-error a side is not a team id
		takesTeam("blue");
		expect(takesTeam(team)).toBe("T1");
	});
});

describe("ids and plain strings (T2)", () => {
	it("uses an id as a string, not a string as an id", () => {
		expectTypeOf<TeamId>().toExtend<string>();
		expectTypeOf<string>().not.toExtend<TeamId>();
		// @ts-expect-error a plain string is not an id until it is parsed
		const loose: TeamId = "T1";
		expect(takesString(loose)).toBe("T1");
	});
});

describe("Brand for values that are not parsed", () => {
	type Second = Brand<number, "GameSecond">;
	type Day = Brand<number, "Day">;

	it("tells two units of the same number apart", () => {
		expectTypeOf<Second>().not.toExtend<Day>();
		expectTypeOf<Second>().toExtend<number>();
		expectTypeOf<number>().not.toExtend<Second>();
	});
});
