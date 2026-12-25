import { copyFileSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA_VERSION } from "@rift-legends/persistence";
import { describe, expect, it } from "vitest";
import {
	careerFolder,
	careerId,
	client,
	forge,
	playFirstDay,
} from "./career.fixtures";

// #2070: opening a career whose projections are out of date folds its old
// facts again. One it cannot read is a damaged career, not a bug.

const { folder, host } = careerFolder();
const fileOf = (id: string) => join(folder(), `${id}.sqlite`);
const COPY = "month-2026-01";

const run = (id: string, sql: string) => {
	const db = new DatabaseSync(fileOf(id));
	db.exec(sql);
	db.close();
};

/** A closed career with a sound copy, changed by `sql` after it. */
const changedCareer = (sql: string, { ironman = false } = {}) => {
	const core = host();
	const game = client(core);
	const id = careerId(game.send("career.create", { ...forge, ironman }));
	playFirstDay(game);
	core.close();
	const copies = join(folder(), "backups", id);
	mkdirSync(copies, { recursive: true });
	copyFileSync(fileOf(id), join(copies, `${COPY}.sqlite`));
	run(id, sql);
	return id;
};

const STALE = "UPDATE projections_meta SET version = 0";
/** `career.created`: only the projections read it once the career is made. */
const FIRST = "WHERE position = 0";
const MALFORMED = `UPDATE facts SET fact = '{' ${FIRST}`;

// SQLite's JSON functions read both of these; the game's parser neither.
const JSON5 = `UPDATE facts SET fact = replace(fact, '"type":', 'type:') ${FIRST}`;
const CONTROL_CHARACTER = `UPDATE facts
	SET fact = replace(fact, '"type":"', '"type":"' || char(1)) ${FIRST}`;

const damaged = { ok: false, error: { code: "career-damaged", params: {} } };

describe("an old fact this build cannot read (#2070)", () => {
	it.each([
		["malformed JSON", MALFORMED],
		["an unquoted key", JSON5],
		["a raw control character", CONTROL_CHARACTER],
		["JSON that is not an object", `UPDATE facts SET fact = '[]' ${FIRST}`],
		[
			"a fact without its type",
			`UPDATE facts SET fact = json_remove(fact, '$.type') ${FIRST}`,
		],
		[
			"a fact under another position",
			`UPDATE facts SET fact = json_set(fact, '$.position', 9999) ${FIRST}`,
		],
	])("is a damaged career with %s", async (_case, sql) => {
		const id = changedCareer(`${STALE}; ${sql}`);
		const before = readFileSync(fileOf(id));
		const game = client(host());

		expect(game.attempt("career.load", { id })).toEqual(damaged);
		expect(await game.library({ action: "list" })).toMatchObject({
			careers: [{ id, status: "damaged", copies: 1 }],
		});
		expect(await game.library({ action: "check", id })).toEqual({
			ok: true,
			health: "damaged",
		});
		expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
		expect(new Set(readdirSync(folder()))).toEqual(
			new Set(["backups", `${id}.sqlite`]),
		);

		const restore = { action: "restore", id, copy: COPY };
		expect(await game.library(restore)).toEqual({ ok: true });
		expect(game.attempt("career.load", { id })).toMatchObject({ ok: true });
	});

	it.each([
		["malformed JSON", `${STALE}; ${MALFORMED}`],
		["an unquoted key", `${STALE}; ${JSON5}`],
		["a raw control character", `${STALE}; ${CONTROL_CHARACTER}`],
		[
			"malformed JSON in the fact of a staff move",
			`${MALFORMED}; INSERT INTO projections_moves
			VALUES (0, 2026, 0, 'someone', 'staff', NULL, NULL, NULL, NULL)`,
		],
	])(
		"lets an ironman career that no longer opens for %s restore its last copy",
		async (_case, sql) => {
			const id = changedCareer(sql, { ironman: true });
			const game = client(host());
			// Before opening it: the list does not know of the damage yet.
			expect(await game.library({ action: "check", id })).toEqual({
				ok: true,
				health: "damaged",
			});
			expect(await game.library({ action: "list" })).toMatchObject({
				careers: [{ id, status: "damaged" }],
			});
			expect(await game.library({ action: "restore", id, copy: COPY })).toEqual(
				{
					ok: true,
				},
			);
		},
	);

	it("writes nothing when the damage shows after the projections are rebuilt", () => {
		const id = changedCareer(`${STALE}; UPDATE state SET state = '{}'`);
		const before = readFileSync(fileOf(id));
		expect(client(host()).attempt("career.load", { id })).toEqual(damaged);
		expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
	});

	it("does not migrate a career of an earlier schema it cannot read", () => {
		const id = changedCareer(
			`${STALE}; ${MALFORMED};
			UPDATE meta SET schema_version = ${SCHEMA_VERSION - 1}`,
		);
		const before = readFileSync(fileOf(id));
		expect(client(host()).attempt("career.load", { id })).toEqual(damaged);
		expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
	});

	it("does not stop a check of a sound career with projections of another version", async () => {
		const id = changedCareer(`${STALE}; DROP TABLE projections_moves`);
		const before = readFileSync(fileOf(id));
		const game = client(host());
		expect(await game.library({ action: "check", id })).toEqual({
			ok: true,
			health: "ok",
		});
		expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
	});

	// Opening reads some old facts even so, but not this one.
	it("does not stop a career whose projections are up to date", () => {
		const id = changedCareer(MALFORMED);
		const game = client(host());
		expect(game.attempt("career.load", { id })).toMatchObject({ ok: true });
	});

	// The host answers it `internal-error` and logs it (#1160).
	it("is not blamed for a rebuild that fails on facts it can read", async () => {
		const id = changedCareer(
			`${STALE}; UPDATE facts SET fact = json_remove(fact, '$.competitions')
			WHERE type = 'season.created'`,
		);
		const game = client(host());
		expect(() => game.attempt("career.load", { id })).toThrow(TypeError);
		expect(await game.library({ action: "list" })).toMatchObject({
			careers: [{ id, status: "ok" }],
		});
	});
});
