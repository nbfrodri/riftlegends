import { z } from "zod";
import { isBirthDate } from "../age.ts";
import { ROLES } from "../roles.ts";
import { PLAYER_ATTRIBUTES } from "./player-attributes.ts";

/** Points that make a legend by rule (plan 53, DU9). */
export const legendThreshold = 25;

const text = z.string().trim().min(1);
const year = z.int().min(2011);
const attribute = z.enum(PLAYER_ATTRIBUTES);
const provenance = z.strictObject({
	source: z.literal("Leaguepedia"),
	domain: z.literal("lol.fandom.com"),
	licence: z.literal("CC BY-SA 3.0"),
	attribution: text,
	retrievedAt: z.iso.datetime(),
	dataDragonVersion: text,
	queries: z
		.array(
			z.strictObject({
				url: z.httpUrl().refine((value) => {
					if (!URL.canParse(value)) return false;
					const url = new URL(value);
					return (
						url.protocol === "https:" &&
						url.host === "lol.fandom.com" &&
						!url.username &&
						!url.password &&
						url.pathname === "/api.php" &&
						url.searchParams.get("action") === "cargoquery"
					);
				}),
				retrievedAt: z.iso.datetime(),
			}),
		)
		.min(1),
});
const legend = z
	.strictObject({
		id: text,
		handle: text,
		birthDate: z.string().refine(isBirthDate),
		residency: z.string(),
		points: z.number().nonnegative(),
		status: z.enum(["rule", "exception"]),
		lastYear: year,
		primeYear: year,
		primeTeam: text,
		level: z.int().min(30).max(99),
		role: z.enum(ROLES),
		league: text,
		games: z.int().min(30),
		attributes: z.record(attribute, z.int().min(40).max(97)),
		estimated: z.array(attribute),
		mains: z.array(text),
		secondary: z.array(text),
		weak: z.array(text),
		mastery: z
			.array(z.strictObject({ champion: text, value: z.int().min(40).max(90) }))
			.min(1),
		poolEstimated: z.literal(true),
	})
	.refine((row) => row.status !== "rule" || row.points >= legendThreshold)
	.refine(
		(row) =>
			row.primeYear <= row.lastYear &&
			row.primeYear > Number(row.birthDate.slice(0, 4)),
	);
export const realLegends = z
	.strictObject({
		provenance,
		season: year,
		players: z.array(legend).min(1),
		checklist: z.record(text, text),
	})
	.refine(
		({ players, season }) =>
			new Set(players.map((row) => row.id)).size === players.length &&
			players.every((row) => row.lastYear < season - 1),
	);
