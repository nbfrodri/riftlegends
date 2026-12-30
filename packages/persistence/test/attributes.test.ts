import { join } from "node:path";
import { PLAYER_ATTRIBUTES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { withTwentyFiveAttributes } from "../attributes";
import { openCareer, SCHEMA_VERSION } from "../index";
import { peek, tempDir, writeFrozen } from "./toy";

// Plan 34, N22 (#901): a career saved with twenty attributes per player opens
// with the twenty-five. The five new ones come from the player's own
// attributes (decision 5) and are marked as estimated; nothing else changes.

const NEW = [
	"lanePressure",
	"matchupKnowledge",
	"skirmishing",
	"workEthic",
	"teamwork",
] as const;

type Attributes = Record<string, number>;
interface Content {
	content: { players: { id: string; estimated?: string[] }[] };
	match: { players: { id: string; attributes: Attributes }[] };
}

/** Twenty attributes at 70, with `values` over them. */
const twenty = (values: Attributes = {}): Attributes =>
	Object.fromEntries(
		PLAYER_ATTRIBUTES.filter(
			(key) => !(NEW as readonly string[]).includes(key),
		).map((key) => [key, values[key] ?? 70]),
	);

/** A content copy with one player, as a career of the build before wrote it. */
const saved = (attributes: Attributes, estimated?: string[]) =>
	JSON.stringify({
		season: 2026,
		content: {
			players: [
				{
					id: "p1",
					team: "t1",
					level: 80,
					...(estimated ? { estimated } : {}),
					mains: ["a"],
				},
			],
		},
		match: {
			players: [
				{
					id: "p1",
					attributes,
					leader: false,
					mastery: [{ champion: "a", value: 90 }],
				},
			],
		},
		version: 1,
	});

const migrated = (json: string) =>
	JSON.parse(withTwentyFiveAttributes(json)) as Content;

/** Mean of two ratings, half to even. */
const mean = (a: number, b: number) => {
	const half = Math.floor((a + b) / 2);
	return (a + b) % 2 === 1 && half % 2 === 1 ? half + 1 : half;
};

describe("the content copy with twenty-five attributes (N22)", () => {
	it("adds the five from the player's own attributes, half to even", () => {
		const attributes = twenty({
			lanes: 81,
			waves: 82,
			experience: 80,
			mechanics: 90,
			aggression: 79,
			consistency: 64,
			focus: 72,
			communication: 77,
			macro: 78,
		});
		const [player] = migrated(saved(attributes)).match.players;
		expect(player?.attributes).toEqual({
			...attributes,
			lanePressure: 82,
			matchupKnowledge: 80,
			skirmishing: 84,
			workEthic: 68,
			teamwork: 78,
		});
		// In the order of the attributes, as a new career's copy has them.
		expect(Object.keys(player?.attributes ?? {})).toEqual([
			...PLAYER_ATTRIBUTES,
		]);
	});

	it("marks the five as estimated, in the order of the attributes", () => {
		const [player] = migrated(saved(twenty(), ["lanes", "teamfight"])).content
			.players;
		expect(player?.estimated).toEqual([
			"lanes",
			"lanePressure",
			"matchupKnowledge",
			"teamfight",
			"skirmishing",
			"workEthic",
			"teamwork",
		]);
		const [unmarked] = migrated(saved(twenty())).content.players;
		expect(unmarked?.estimated).toEqual([...NEW]);
	});

	it("changes nothing else of the player", () => {
		const before = JSON.parse(saved(twenty(), ["lanes"]));
		const after = migrated(saved(twenty(), ["lanes"]));
		expect(after.content.players[0]).toEqual({
			...before.content.players[0],
			estimated: ["lanes", ...NEW],
		});
		expect(after.match.players[0]).toEqual({
			...before.match.players[0],
			attributes: expect.any(Object),
		});
		expect({ ...after, content: null, match: null }).toEqual({
			...before,
			content: null,
			match: null,
		});
	});

	it("refuses a player without one of the attributes they come from", () => {
		const { waves: _, ...attributes } = twenty();
		expect(() => withTwentyFiveAttributes(saved(attributes))).toThrow(
			"Player p1 has no lanes or waves",
		);
	});

	it("does nothing to a copy that has them", () => {
		const once = withTwentyFiveAttributes(saved(twenty(), ["lanes"]));
		expect(withTwentyFiveAttributes(once)).toBe(once);
	});

	it("leaves a copy without players as it is", () => {
		const toy = '{"teams":[{"id":"t1","name":"Forge"}],"season":2026}';
		expect(withTwentyFiveAttributes(toy)).toBe(toy);
	});
});

describe("a saved career of schema v2 (N22)", () => {
	const dir = tempDir();

	/** The frozen career of the build before plan 34, in a file of its own. */
	const fixture = () => {
		return writeFrozen(join(dir(), "career.sqlite"), "schema-v2.sql");
	};

	const table = (path: string, sql: string) =>
		peek(path, (db) => db.prepare(sql).all());
	const contentOf = (path: string) =>
		JSON.parse(
			String(table(path, "SELECT json FROM content")[0]?.json),
		) as Content;

	it("opens with twenty-five attributes per player, the five estimated", () => {
		const path = fixture();
		const before = contentOf(path);
		const kept = ["facts", "series"].map((name) =>
			table(path, `SELECT * FROM ${name} ORDER BY 1`),
		);

		openCareer(path).close();

		const after = contentOf(path);
		expect(after.match.players).toHaveLength(before.match.players.length);
		for (const [index, player] of after.match.players.entries()) {
			const old = before.match.players[index];
			const a = old?.attributes ?? {};
			const value = (key: string) => a[key] ?? Number.NaN;
			expect(Object.keys(player.attributes)).toEqual([...PLAYER_ATTRIBUTES]);
			expect(player).toEqual({
				...old,
				attributes: {
					...a,
					lanePressure: mean(value("lanes"), value("waves")),
					matchupKnowledge: mean(value("lanes"), value("experience")),
					skirmishing: mean(value("mechanics"), value("aggression")),
					workEthic: mean(value("consistency"), value("focus")),
					teamwork: mean(value("communication"), value("macro")),
				},
			});
		}
		// Level, mains and the rest of each player stay; the five are estimated.
		expect(after.content.players).toEqual(
			before.content.players.map((player) => ({
				...player,
				estimated: [...(player.estimated ?? []), ...NEW],
			})),
		);
		expect({ ...after, content: null, match: null }).toEqual({
			...before,
			content: null,
			match: null,
			// The empty lists of v31 (#1800).
			people: {
				secondDivisions: { teams: [], players: [], staff: [], academies: [] },
				legends: [],
				freeAgents: [],
			},
		});
		expect(
			["facts", "series"].map((name) =>
				table(path, `SELECT * FROM ${name} ORDER BY 1`),
			),
		).toEqual(kept);
		expect(table(path, "SELECT schema_version FROM meta")).toEqual([
			{ schema_version: SCHEMA_VERSION },
		]);
	});

	it("does nothing when it opens again", () => {
		const path = fixture();
		const tables = () =>
			["meta", "content", "facts", "state", "series"].map((name) =>
				table(path, `SELECT * FROM ${name} ORDER BY 1`),
			);
		openCareer(path).close();
		const once = tables();

		openCareer(path).close();
		expect(tables()).toEqual(once);
	});
});
