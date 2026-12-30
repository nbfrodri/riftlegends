import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { CareerTooNew, openCareer, SCHEMA_VERSION } from "../index";
import { content, created, meta, peek, tempDir } from "./toy";

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");

describe("schema v1", () => {
	it("creates the meta, content, facts, state, series and projection tables", () => {
		created(file()).store.close();
		const tables = peek(file(), (db) =>
			db
				.prepare(
					"SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name",
				)
				.all()
				.map((row) => row.name),
		);
		expect(tables).toEqual([
			"content",
			"facts",
			"meta",
			"projections_head_to_head",
			"projections_honours",
			"projections_mail",
			"projections_managers",
			"projections_meta",
			"projections_moves",
			"projections_placings",
			"projections_players",
			"projections_ranking_series",
			"projections_ranking_weeks",
			"projections_rosters",
			"projections_teams",
			"projections_titles",
			"projections_trajectory",
			"projections_weeks",
			"series",
			"state",
		]);
	});

	it("stores the versions, the game date and the content of the career", () => {
		created(file()).store.close();
		const store = openCareer(file());
		const loaded = store.load();
		store.close();
		// v2 adds what the career manager lists (plan 28, #804); v3, the five
		// attributes of plan 34 (#901); v4, the rules of #904 in the content copy;
		// v5, the gold of #1115 in it; v6, the sacking option in the state (#1097);
		// v7, the board history and the sacking in it (#1098); v8, the gold of an
		// inhibitor in the content copy (#1133); v9, the elder after the soul in
		// it (#905); v10, the levels and items of each player in it (#338); v11,
		// whether each champion is melee in it (#1548); v12, optional stats from
		// the previous season (#1331); v13, the series rows of closed seasons
		// under their year, which older builds would not check (#1429); v14, the
		// open offers and the closed seasons the reputation reads in the state
		// (#1101); v15, the staff and its positions (#1438); v16, the AI
		// managers in the state (#1758); v17, player personalities in the
		// content copy (#1614); v18, the early fade in its rules (#354); v19,
		// the chances of the plays in them (#1347); v20, the drake effects in
		// them (#911, #912); v21, the objective gold of patch 26.1 (#893) and
		// how often the baron is taken (#1254); v22, how often a won lane kills
		// (#540); v23, the contracts in the state (#1613); v24, the offers of the
		// market in the state (#1617); v25, what the gold lead weighs in each kind
		// of contest in them (#1926); v26, how often the baron is taken after
		// picking off a rival in them (#1982); v27, without any of the baron's
		// chances in them (#2005); v28, the day without series the career rests
		// on in the state (#1741); v29, the seed and the years of the players in
		// the state (#1433); v30, the gold of patch 26.01 in the rules (#1301);
		// v31, the people outside the top leagues in the content copy, with empty
		// lists in an older career (#1800).
		// Older builds reject the new fields.
		expect(SCHEMA_VERSION).toBe(31);
		expect(loaded.meta).toEqual({
			schemaVersion: SCHEMA_VERSION,
			...meta,
			gameDate: "2026-01-02",
		});
		expect(loaded.content).toEqual(content);
	});

	it("keeps the content copy byte for byte, keys in their order", () => {
		created(file()).store.close();
		const json = peek(
			file(),
			(db) => db.prepare("SELECT json FROM content").get()?.json,
		);
		expect(json).toBe(content);
	});

	it("does not create a career over an existing database", () => {
		created(file()).store.close();
		const before = peek(file(), (db) =>
			db.prepare("SELECT count(*) AS n FROM facts").get(),
		);
		expect(() => created(file())).toThrow(/already/);
		expect(
			peek(file(), (db) => db.prepare("SELECT count(*) AS n FROM facts").get()),
		).toEqual(before);
	});

	it("does not create a file when opening a career that is not there", () => {
		expect(() => openCareer(file())).toThrow(/not found/);
		expect(existsSync(file())).toBe(false);
	});

	it("does not open a file that is not a career", () => {
		writeFileSync(file(), "");
		expect(() => openCareer(file())).toThrow(/not a career/);
	});

	it("does not open a career of a newer schema version", () => {
		created(file()).store.close();
		const db = new DatabaseSync(file());
		db.exec(`UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`);
		db.close();
		expect(() => openCareer(file())).toThrow(CareerTooNew);
	});
});
