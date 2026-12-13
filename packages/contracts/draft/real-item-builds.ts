import { z } from "zod";
import type { Item } from "./match";

// The pipeline runs this file with plain Node, which cannot load `./index.ts`
// (extensionless imports): the lists repeat `ROLES`, the generic items of
// `match.ts` and the champion kinds of the core, and tests keep them equal.
const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;

/** The nine generic items the simulation decides with (#338). */
export const ITEM_CATEGORIES = [
	"boots",
	"crit",
	"fighter",
	"mage",
	"tank",
	"utility",
	"armor",
	"magicResist",
	"antiHeal",
] as const satisfies readonly Item[];

/** `championKind` of the core (plan 08, #326). */
export const ITEM_CHAMPION_KINDS = [
	"enchanter",
	"tank",
	"carry",
	"engage",
	"mage",
	"assassin",
] as const;

/** A champion's list needs this many games of the champion in the role. */
export const MIN_BUILD_GAMES = 10;
/** Items of a champion's list, the most bought first. */
export const MAX_BUILD_ITEMS = 12;
/** A kind or role list also keeps this many items of each category it has. */
export const MIN_PER_CATEGORY = 4;

const count = z.number().int().min(0);
const itemId = z.number().int().positive();
const role = z.enum(ROLES);
const kind = z.enum(ITEM_CHAMPION_KINDS);

const distinct = <T>(values: readonly T[]) =>
	new Set(values).size === values.length;

const ranked = (max: number) =>
	z
		.array(itemId)
		.min(1)
		.max(max)
		.refine(distinct, "An item appears once in a list");
const fallback = ranked(
	MAX_BUILD_ITEMS + ITEM_CATEGORIES.length * MIN_PER_CATEGORY,
);

/**
 * The items pros buy, per champion and role (plan 46, #1526): finished items
 * of Leaguepedia's scoreboards counted per champion and role, with the
 * category the simulation uses for each. Only item ids and categories: no
 * names, icons or descriptions, and no game, team or player.
 */
export const realItemBuildsSchema = z
	.strictObject({
		provenance: z.strictObject({
			builds: z.strictObject({
				source: z.literal("Leaguepedia"),
				domain: z.literal("lol.fandom.com"),
				licence: z.string().min(1),
				attribution: z.string().min(1),
				season: z.number().int(),
				/** Scoreboard rows of a known champion and role. */
				rows: count,
				/** Item names of those rows without a CommunityDragon id. */
				unmatched: count,
				minGames: z.literal(MIN_BUILD_GAMES),
				maxItems: z.literal(MAX_BUILD_ITEMS),
			}),
			items: z.strictObject({
				source: z.literal("CommunityDragon"),
				patch: z.string().min(1),
				url: z.url(),
				retrievedAt: z.string().min(1),
			}),
		}),
		items: z.array(
			z.strictObject({
				id: itemId,
				categories: z
					.array(z.enum(ITEM_CATEGORIES))
					.min(1)
					.refine(distinct, "A category appears once"),
			}),
		),
		/** Every real champion with its kind, for the kind fallback. */
		champions: z.array(
			z.strictObject({ champion: z.string().min(1), kind }),
		),
		builds: z.array(
			z.strictObject({
				champion: z.string().min(1),
				role,
				/** Games of the champion in the role. */
				games: count.min(MIN_BUILD_GAMES),
				items: ranked(MAX_BUILD_ITEMS),
			}),
		),
		kinds: z.array(z.strictObject({ kind, role, items: fallback })),
		roles: z.array(z.strictObject({ role, items: fallback })),
	})
	.superRefine((file, ctx) => {
		const fail = (message: string) => ctx.addIssue({ code: "custom", message });
		const known = new Set(file.items.map(({ id }) => id));
		if (known.size !== file.items.length) fail("Duplicated item");
		const lists = [...file.builds, ...file.kinds, ...file.roles];
		for (const id of lists.flatMap(({ items }) => items))
			if (!known.has(id)) fail(`Item ${id} has no categories`);
		const champions = new Set(file.champions.map(({ champion }) => champion));
		if (champions.size !== file.champions.length) fail("Duplicated champion");
		for (const { champion } of file.builds)
			if (!champions.has(champion)) fail(`Unknown champion ${champion}`);
		const keys = (values: readonly string[]) => {
			if (!distinct(values)) fail("Duplicated list");
		};
		keys(file.builds.map(({ champion, role }) => `${champion}/${role}`));
		keys(file.kinds.map(({ kind, role }) => `${kind}/${role}`));
		keys(file.roles.map(({ role }) => role));
	});

export type RealItemBuilds = z.infer<typeof realItemBuildsSchema>;
