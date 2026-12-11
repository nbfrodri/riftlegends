import {
	NATURE_RULES,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	type Role,
} from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { assignNatures, type ChampionTraits } from "./natures.ts";

// Plan 40 §3, «Jugadores sin datos suficientes»: a nature estimated from the
// player's own attributes and mains, centered on the mean of the role.

const average = Object.fromEntries(
	PLAYER_ATTRIBUTES.map((key) => [key, 60]),
) as Record<PlayerAttribute, number>;

const player = (
	id: string,
	role: Role,
	attributes: Partial<Record<PlayerAttribute, number>> = {},
	mains: readonly string[] = [],
) => ({ id, role, mains, attributes: { ...average, ...attributes } });

const champions: ReadonlyMap<string, ChampionTraits> = new Map([
	["rell", { archetypes: ["engage", "tank"], kit: [] }],
	["thresh", { archetypes: ["pick", "peel"], kit: ["hook"] }],
	["janna", { archetypes: ["utility"], kit: ["enchanter", "disengage"] }],
	["lulu", { archetypes: ["peel", "utility"], kit: ["enchanter"] }],
]);

/** Natures of players without games: all estimated. */
const estimateNatures = (
	players: Parameters<typeof assignNatures>[0],
	traits: ReadonlyMap<string, ChampionTraits>,
) => assignNatures(players, traits, new Map());

const natureOf = (rows: ReturnType<typeof estimateNatures>, id: string) =>
	rows.find((row) => row.id === id)?.nature;

test("each player gets an estimated primary of their role, with no secondary", () => {
	const rows = estimateNatures(
		[
			player("t1", "top", { versatility: 80 }),
			player("t2", "top", { mechanics: 75 }),
			player("j1", "jungle", { positioning: 40 }),
			player("j2", "jungle"),
			player("s1", "support", {}, ["rell"]),
			player("s2", "support", {}, ["lulu"]),
		],
		champions,
	);
	for (const row of rows) {
		expect(row.nature.secondary, row.id).toBeUndefined();
		expect(NATURE_RULES[row.nature.primary].roles, row.id).toContain(row.role);
		expect(row.estimated?.at(-1), row.id).toBe("nature");
	}
});

test("keeps the estimated attributes and adds the nature after them", () => {
	const [row] = estimateNatures(
		[{ ...player("m1", "mid"), estimated: ["shotcalling", "focus"] as const }],
		champions,
	);
	expect(row?.estimated).toEqual(["shotcalling", "focus", "nature"]);
});

test("the axis furthest from the role mean decides, on either side", () => {
	const rows = estimateNatures(
		[
			player("rich", "mid", { lanes: 90, farming: 90 }),
			player("poor", "mid", { lanes: 30, farming: 30 }),
			player("reckless", "mid", { positioning: 20 }),
			player("safe", "mid", { positioning: 95 }),
			player("fighter", "mid", { mechanics: 95 }),
			player("wide", "mid", { versatility: 95 }),
			player("narrow", "mid", { versatility: 20 }),
		],
		champions,
	);
	expect(
		Object.fromEntries(rows.map((row) => [row.id, row.nature.primary])),
	).toEqual({
		rich: "star",
		poor: "weakside",
		reckless: "aggressive",
		safe: "calculated",
		fighter: "teamfighter",
		wide: "versatile",
		narrow: "specialist",
	});
});

test("roams or farms outside support: roaming against farming", () => {
	const rows = estimateNatures(
		[
			player("roamer", "top", { roaming: 95 }),
			player("farmer", "top", { roaming: 20 }),
			player("plain", "top"),
		],
		champions,
	);
	expect(natureOf(rows, "roamer")?.primary).toBe("playmaker");
	expect(natureOf(rows, "farmer")?.primary).toBe("scaling");
});

test("a support engages or protects by the kinds of their mains", () => {
	const rows = estimateNatures(
		[
			player("engager", "support", {}, ["rell", "thresh"]),
			player("peeler", "support", {}, ["janna", "lulu"]),
			player("mixed", "support", {}, ["thresh", "janna"]),
		],
		champions,
	);
	expect(natureOf(rows, "engager")?.primary).toBe("playmaker");
	expect(natureOf(rows, "peeler")?.primary).toBe("protector");
});

test("never gives a nature of another role: no star support, no aggressive top", () => {
	const rows = estimateNatures(
		[
			player("s1", "support", { lanes: 99, farming: 99 }),
			player("s2", "support"),
			player("t1", "top", { positioning: 5 }),
			player("t2", "top"),
		],
		champions,
	);
	expect(natureOf(rows, "s1")?.primary).not.toBe("star");
	expect(natureOf(rows, "t1")?.primary).not.toBe("aggressive");
});

test("a tie goes to the first nature of the catalog", () => {
	const rows = estimateNatures(
		[player("a", "jungle"), player("b", "jungle"), player("c", "support")],
		champions,
	);
	expect(rows.map((row) => row.nature.primary)).toEqual([
		"star",
		"star",
		"aggressive",
	]);
});

test("measures with 8 games or more; with fewer, estimates and marks it (P4)", () => {
	const players = [
		player("veteran", "mid", { lanes: 20, farming: 20 }),
		player("rookie", "mid", { lanes: 20, farming: 20 }),
		player("unseen", "mid", { lanes: 20, farming: 20 }),
		player("unclear", "mid", { lanes: 20, farming: 20 }),
		player("rest", "mid"),
	];
	const measured = new Map([
		["veteran\u0000mid", { games: 8, nature: { primary: "star" as const } }],
		["rookie\u0000mid", { games: 7, nature: { primary: "star" as const } }],
		["unclear\u0000mid", { games: 30, nature: undefined }],
	]);
	const rows = assignNatures(players, champions, measured);
	expect(
		rows.map((row) => [
			row.nature.primary,
			"estimated" in row ? row.estimated : undefined,
		]),
	).toEqual([
		["star", undefined],
		["weakside", ["nature"]],
		["weakside", ["nature"]],
		["weakside", ["nature"]],
		["star", ["nature"]],
	]);
});
