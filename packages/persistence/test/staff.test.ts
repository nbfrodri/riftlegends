import { join } from "node:path";
import { staffMember } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { MIGRATIONS, openCareer, SCHEMA_VERSION } from "../index";
import { withEmptyPeople } from "../people";
import {
	withBaronAfterPick,
	withDrakeEffects,
	withEarlyFade,
	withGoldWeights,
	withLaneKills,
	withObjectiveRules,
	withPatchGold,
	withPlayChances,
	withSideAndNoBaronPlays,
} from "../rules";
import { withStaff } from "../staff";
import frozen from "../staff-v15.json";
import { peek, tempDir, writeFrozen } from "./toy";

// Plan 29, M1 (#1438): a career saved without staff opens with the staff of
// its teams in its content copy, and its state with no position set by the
// manager yet, by a numbered migration that does not touch its facts.

/** A content copy with these teams, in the order a career writes its keys. */
const copyOf = (teams: readonly string[], extra: object = {}) =>
	JSON.stringify({
		content: { teams: teams.map((id) => ({ id })) },
		match: {
			players: [],
			teams: teams.map((id) => ({ id })),
			...extra,
			champions: [],
		},
		version: 7,
	});

describe("the staff of a content copy (M1)", () => {
	it("gives each team its staff, right after the teams", () => {
		const migrated = JSON.parse(withStaff(copyOf(["Gen.G", "nobody"])));
		const genG = frozen.filter(({ team }) => team === "Gen.G");
		expect(genG.length).toBeGreaterThan(1);
		expect(Object.keys(migrated.match)).toEqual([
			"players",
			"teams",
			"staff",
			"champions",
		]);
		expect(migrated.match.staff).toEqual(genG);
		expect({ ...migrated, match: null }).toEqual({
			...JSON.parse(copyOf(["Gen.G", "nobody"])),
			match: null,
		});
	});

	it("keeps the staff of the teams in the order of this build", () => {
		const teams = ["T1", "Gen.G"];
		const { match } = JSON.parse(withStaff(copyOf(teams)));
		expect(match.staff).toEqual(
			frozen.filter(({ team }) => teams.includes(team)),
		);
	});

	it("leaves a copy that has its staff as it is", () => {
		const copy = copyOf(["Gen.G"], { staff: [] });
		expect(withStaff(copy)).toBe(copy);
	});

	it("leaves a copy whose teams have no staff as it is", () => {
		const fictional = copyOf(["forge", "tide"]);
		expect(withStaff(fictional)).toBe(fictional);
		const toy = '{"teams":[{"id":"t1","name":"Forge"}],"season":2026}';
		expect(withStaff(toy)).toBe(toy);
	});

	it("is frozen staff of the content contract, each person once", () => {
		for (const member of frozen) staffMember.parse(member);
		expect(new Set(frozen.map(({ id }) => id)).size).toBe(frozen.length);
	});
});

describe("a saved career of schema v14", () => {
	const dir = tempDir();
	const fixture = () =>
		writeFrozen(join(dir(), "career.sqlite"), "schema-v14.sql");

	const read = (path: string) =>
		peek(path, (db) => ({
			state: JSON.parse(
				String(db.prepare("SELECT state FROM state").get()?.state),
			),
			content: db.prepare("SELECT json FROM content").get()?.json,
			facts: db.prepare("SELECT * FROM facts ORDER BY position").all(),
			schema: db.prepare("SELECT schema_version FROM meta").get()
				?.schema_version,
		}));

	it("opens with no position set by the manager, and keeps its facts", () => {
		const path = fixture();
		const before = read(path);
		expect(before.state).not.toHaveProperty("staffPositions");
		openCareer(path).close();
		const after = read(path);
		expect(after.schema).toBe(SCHEMA_VERSION);
		expect(after.state).toEqual({
			...before.state,
			staffPositions: {},
			// v29 (#1433).
			seed: 5,
			development: [],
		});
		// Its content is the fictional set, which has no staff: only the early
		// fade of v18 (#354), the plays of v19 (#1347), the drake effects of v20
		// (#911), the objectives of v21 (#893, #1254), the lane kills of v22
		// (#540), the gold weights of v25 (#1926) are added to it, and the
		// baron after a pick of v26 (#1982) goes with the rest of its chances in
		// v27 (#2005), and the gold of v30 (#1301) replaces the old one. The
		// people of v31 (#1800) are empty lists.
		expect(after.content).toBe(
			withEmptyPeople(
				withPatchGold(
					withSideAndNoBaronPlays(
						withBaronAfterPick(
							withGoldWeights(
								withLaneKills(
									withObjectiveRules(
										withDrakeEffects(
											withPlayChances(withEarlyFade(String(before.content))),
										),
									),
								),
							),
						),
					),
				),
			),
		);
		expect(after.facts).toEqual(before.facts);
	});

	it("does nothing the second time", () => {
		const path = fixture();
		openCareer(path).close();
		const once = read(path);
		openCareer(path).close();
		expect(read(path)).toEqual(once);
	});

	it("leaves a state that has them as it is", () => {
		const migrate = MIGRATIONS[13]?.state;
		const state = JSON.stringify({
			id: "c",
			staffPositions: { t1: { analysts: [], positionalCoaches: {} } },
		});
		expect(migrate?.(state)).toBe(state);
		expect(migrate?.("")).toBe("");
	});
});
