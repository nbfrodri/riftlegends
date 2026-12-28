import { seriesSummary, statSums, teamStatSums } from "@rift-legends/contracts";
import type {
	ProjectionContext,
	Projections,
	TrajectoryRow,
} from "@rift-legends/core";
import { z } from "zod";
import { mailContext } from "./mail";
import { rankingContext } from "./ranking";

// Validate cached rows and the context handed to the next command.
export const metaRow = z.object({
	position: z.int(),
	context: z.string().nullable(),
});
const playerSums = {
	player: z.string(),
	role: z.string(),
	champion: z.string(),
	participation: z.int(),
	rating: z.int(),
	...statSums.shape,
};
const teamSums = { team: z.string(), ...teamStatSums.shape };
const contextRow = z.strictObject({
	team: z.string(),
	splits: z.record(
		z.string(),
		z.array(
			z.strictObject({
				split: z.string(),
				stages: z.array(z.string()),
				title: z.string().nullable(),
				final: z.boolean(),
			}),
		),
	),
	candidates: z.record(
		z.string(),
		z.strictObject({
			winner: z.string(),
			loser: z.string(),
			score: z.tuple([z.int(), z.int()]),
			mvp: seriesSummary.shape.mvp,
		}),
	),
	day: z.int(),
	year: z.int().nullable(),
	finals: z.record(z.string(), z.string()),
	coach: z
		.strictObject({ ai: z.string().nullable(), now: z.string().nullable() })
		.nullish(),
	ranking: rankingContext.optional(),
	week: z.int().optional(),
	mail: mailContext.optional(),
	pending: z
		.strictObject({
			games: z.array(
				z.strictObject({
					winner: z.string(),
					lines: z.array(
						z.object({
							player: z.string(),
							team: z.string(),
							champion: z.string(),
							kills: z.int(),
							deaths: z.int(),
							assists: z.int(),
							gold: z.int(),
							participation: z.int(),
							rating: z.int(),
						}),
					),
				}),
			),
			players: z.array(z.strictObject(playerSums)),
			teams: z.array(z.strictObject(teamSums)),
		})
		.optional(),
});
export const contextOf = (json: string): ProjectionContext =>
	contextRow.parse(JSON.parse(json));
const keys = { year: z.int(), competition: z.string() };
export const playerRow = z.object({ ...keys, ...playerSums });
export const teamRow = z.object({ ...keys, ...teamSums });
export const pairRow = z.object({
	year: z.int(),
	team_a: z.string(),
	team_b: z.string(),
	series_a: z.int(),
	series_b: z.int(),
	games_a: z.int(),
	games_b: z.int(),
});

const trajectoryRow = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("arrived"),
		position: z.int(),
		year: z.int(),
		team: z.string(),
		day: z.int(),
	}),
	z.strictObject({
		kind: z.literal("result"),
		year: z.int(),
		team: z.string(),
		competition: z.string(),
		stage: z.string(),
		rank: z.int(),
	}),
	z.strictObject({
		kind: z.literal("objective"),
		year: z.int(),
		team: z.string(),
		met: z.boolean(),
	}),
	z.strictObject({
		kind: z.literal("sacked"),
		position: z.int(),
		year: z.int(),
		team: z.string(),
		day: z.int(),
		reason: z.string(),
	}),
]);
export const trajectoryOf = (json: string): TrajectoryRow =>
	trajectoryRow.parse(JSON.parse(json));

const managerRow = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("season"),
		position: z.int(),
		year: z.int(),
	}),
	z.strictObject({
		kind: z.enum(["hired", "left"]),
		position: z.int(),
		year: z.int(),
		day: z.int(),
		team: z.string(),
		manager: z.string(),
		reason: z.enum(["sacked", "replaced"]).nullable(),
	}),
]);
export const managerOf = (json: string): Projections["managers"][number] =>
	managerRow.parse(JSON.parse(json));
