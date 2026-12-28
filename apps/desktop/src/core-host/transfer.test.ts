import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
	writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import { SCHEMA_VERSION } from "@rift-legends/persistence";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	careerFolder,
	careerId,
	client,
	forge,
	playFirstDay,
	restUntilSeries,
} from "./career.fixtures";

// Plan 28, #810: main asks the core to export a career to the path of its
// save dialog and to import the file of its open dialog. Only main sends
// these messages; the core still checks them, and the file it imports.

vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return { ...fs, writeSync: vi.fn(fs.writeSync) };
});

const { folder, host } = careerFolder();

let out: string | undefined;
afterEach(() => {
	if (out) rmSync(out, { recursive: true, force: true });
	out = undefined;
});
/** A folder of the user's, outside the careers folder. */
const outside = () => {
	out ??= mkdtempSync(join(tmpdir(), "rift-export-"));
	return out;
};

type Core = ReturnType<typeof host>;

let next = 100;
const exportCareer = async (core: Core, career: unknown, path: unknown) =>
	(await core.handle({ id: next++, op: "export", career, path })).result;
const importCareer = async (core: Core, path: unknown) =>
	(await core.handle({ id: next++, op: "import", path })).result;

/** A career that has played a day, still open on `core`. */
const played = () => {
	const core = host();
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	restUntilSeries(game);
	const { day } = game.query("season.overview", {}) as { day: number };
	game.send("season.playDay", { day, maxSeries: 1 });
	return { core, game, id };
};

/** A career whose first day is over, so it has saved series; still open. */
const playedDay = () => {
	const core = host();
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	playFirstDay(game);
	return { core, game, id };
};

/** The id of the career `path` imports. */
const imported = async (core: Core, path: string) => {
	const result = await importCareer(core, path);
	if (!result.ok || !("id" in result))
		throw new Error(`import: ${JSON.stringify(result)}`);
	return result.id;
};

const careerFiles = () =>
	readdirSync(folder())
		.filter((name) => name.endsWith(".sqlite"))
		.sort();

describe("exporting and importing through the host (X1 to X4)", () => {
	it("reports disk-full when writing the unpacked SQLite", async () => {
		const { core, id } = played();
		const path = join(outside(), "forge.rlcareer");
		expect(await exportCareer(core, id, path)).toEqual({ ok: true });
		const before = readdirSync(folder()).sort();
		vi.mocked(writeSync).mockImplementationOnce(() => {
			throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
		});
		expect(await importCareer(core, path)).toEqual({
			ok: false,
			error: { code: "save-failed", params: { reason: "disk-full" } },
		});
		expect(readdirSync(folder()).sort()).toEqual(before);
	});

	it("reports a disk error while inspecting the imported copy, not a bad file", async () => {
		const { core, id } = played();
		const path = join(outside(), "forge.rlcareer");
		expect(await exportCareer(core, id, path)).toEqual({ ok: true });
		const before = readdirSync(folder()).sort();
		const prepare = DatabaseSync.prototype.prepare;
		const spy = vi
			.spyOn(DatabaseSync.prototype, "prepare")
			.mockImplementation(function (this: DatabaseSync, sql: string) {
				if (sql !== "PRAGMA quick_check") return prepare.call(this, sql);
				throw Object.assign(new Error("disk I/O error"), {
					code: "ERR_SQLITE_ERROR",
					errcode: 266,
				});
			});
		try {
			expect(await importCareer(core, path)).toEqual({
				ok: false,
				error: { code: "save-failed", params: { reason: "disk-error" } },
			});
			expect(spy).toHaveBeenCalledWith("PRAGMA quick_check");
		} finally {
			spy.mockRestore();
		}
		expect(readdirSync(folder()).sort()).toEqual(before);
	});

	it("imports an exported career as a new one that loads where it was", async () => {
		const { core, game, id } = played();
		const path = join(outside(), "Forge 2026.rlcareer");
		expect(await exportCareer(core, id, path)).toEqual({ ok: true });
		const copy = await imported(core, path);
		expect(copy).not.toBe(id);

		const other = client(core);
		const loaded = other.attempt("career.load", { id: copy });
		expect(loaded).toEqual(
			expect.objectContaining({ ok: true, position: game.position() }),
		);
		expect(other.query("season.overview", {})).toEqual(
			game.query("season.overview", {}),
		);
		const listed = await client(core).library({ action: "list" });
		expect(
			listed.ok &&
				"careers" in listed &&
				listed.careers.map((career) => [
					career.id,
					"name" in career && career.name,
				]),
		).toEqual(
			expect.arrayContaining([
				[id, "Forge 2026"],
				[copy, "Forge 2026 (2)"],
			]),
		);
	});

	it("keeps a career and its imported copy open in two sessions", async () => {
		const { core, id } = played();
		const path = join(outside(), "forge.rlcareer");
		await exportCareer(core, id, path);
		const copy = await imported(core, path);
		const second = client(core);
		second.send("career.load", { id: copy });
		// Loading the original again closes only the original's session.
		client(core).send("career.load", { id });
		// The user's series opens the first day (#1035): the copy simulates it.
		const schedule = second.query("competition.schedule", {
			team: forge.team,
		}) as unknown as { id: string; status: string }[];
		const pending = schedule.find(({ status }) => status !== "played")?.id;
		expect(pending).toBeDefined();
		expect(
			second.attempt("season.simulateSeries", { series: pending }),
		).toEqual(expect.objectContaining({ ok: true }));
	});

	it("answers each message after the ones sent before it", async () => {
		const { core, id } = played();
		const order: string[] = [];
		await Promise.all([
			core
				.handle({
					id: 1,
					op: "export",
					career: id,
					path: join(outside(), "a.rlcareer"),
				})
				.then(() => order.push("export")),
			core
				.handle({ id: 2, op: "library", body: '{"action":"list"}' })
				.then(() => order.push("list")),
		]);
		expect(order).toEqual(["export", "list"]);
	});
});

describe("files the core refuses to import (X2, X5)", () => {
	/** A file exported from a played career, then changed with `sql`. */
	const forged = async (sql: string, play = played) => {
		const { core, id } = play();
		const path = join(outside(), "forged.rlcareer");
		await exportCareer(core, id, path);
		// Changed as the SQLite it is: the previous format, not compressed.
		writeFileSync(path, gunzipSync(readFileSync(path)));
		const db = new DatabaseSync(path);
		db.exec(sql);
		db.close();
		return { core, path, before: careerFiles() };
	};

	it("refuses a file that is not a career with career-invalid", async () => {
		const core = host();
		const path = join(outside(), "notes.rlcareer");
		writeFileSync(path, "not a database");
		expect(await importCareer(core, path)).toEqual({
			ok: false,
			error: { code: "career-invalid", params: {} },
		});
		expect(readdirSync(outside())).toEqual(["notes.rlcareer"]);
	});

	it("refuses a career of a newer schema with career-too-new", async () => {
		const { core, path, before } = await forged(
			`UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`,
		);
		expect(await importCareer(core, path)).toEqual({
			ok: false,
			error: { code: "career-too-new", params: {} },
		});
		expect(careerFiles()).toEqual(before);
	});

	it("refuses a career of newer rules with career-too-new", async () => {
		const { core, path, before } = await forged(
			"UPDATE state SET state = json_set(state, '$.versions.sim', 1000000)",
		);
		expect(await importCareer(core, path)).toEqual({
			ok: false,
			error: { code: "career-too-new", params: {} },
		});
		expect(careerFiles()).toEqual(before);
	});

	// #966: the saved state is checked before the career joins the folder.
	it.each([
		["a gap in earlier facts", "DELETE FROM facts WHERE position = 1"],
		["a negative last_expected", "UPDATE state SET last_expected = -1"],
		[
			"last_expected beyond the state",
			"UPDATE state SET last_expected = position + 1",
		],
		[
			"a text position in an earlier fact",
			"UPDATE facts SET fact = json_set(fact, '$.position', '0') WHERE position = 0",
		],
		[
			"a mismatched position in an earlier fact",
			"UPDATE facts SET fact = json_set(fact, '$.position', 99) WHERE position = 0",
		],
		[
			"facts beyond the state position",
			"UPDATE state SET position = position - 1",
		],
		[
			"a state without objectives",
			"UPDATE state SET state = json_remove(state, '$.objectives')",
		],
		[
			"objectives that are not objectives",
			"UPDATE state SET state = json_set(state, '$.objectives', json('[{\"kind\":\"win\"}]'))",
		],
		[
			"a season record with no saved series",
			"UPDATE state SET state = json_set(state, '$.season.season.records[0]', 'missing')",
		],
		[
			"a saved series that is not a series record",
			"UPDATE series SET record = '{}'",
		],
		[
			"a content copy with a player without attributes",
			"UPDATE content SET json = json_remove(json, '$.match.players[0].attributes')",
		],
		[
			"a saved series that names another series",
			"UPDATE series SET record = json_set(record, '$.id', 'other')",
		],
		[
			"a broken $map tag in the state",
			"UPDATE state SET state = '{\"$map\":1}'",
		],
		[
			"an archived series that is not a series record",
			"INSERT INTO series SELECT '2025:' || id, '{}' FROM series LIMIT 1",
		],
		[
			"an archived series that names another series",
			"INSERT INTO series SELECT '2025:' || id, json_set(record, '$.id', 'other') FROM series LIMIT 1",
		],
		[
			"an archived series of the season in play",
			"INSERT INTO series SELECT '2026:' || id, record FROM series LIMIT 1",
		],
		[
			"a broken $set tag in a series",
			"UPDATE series SET record = '{\"$set\":1}'",
		],
	])("refuses %s with career-invalid", async (_case, sql) => {
		const { core, path, before } = await forged(sql, playedDay);
		expect(await importCareer(core, path)).toEqual({
			ok: false,
			error: { code: "career-invalid", params: {} },
		});
		expect(careerFiles()).toEqual(before);
	});

	it("refuses a career whose state the core cannot read", async () => {
		const { core, path, before } = await forged(
			"UPDATE state SET state = '{}'",
		);
		expect(await importCareer(core, path)).toEqual({
			ok: false,
			error: { code: "career-invalid", params: {} },
		});
		expect(careerFiles()).toEqual(before);
	});
});

describe("exports the core cannot write", () => {
	it("does not know a career with no file", async () => {
		const core = host();
		const id = "0b0e7c1e-2f43-4d3a-9a51-6f0e8f1c2d3b";
		expect(await exportCareer(core, id, join(outside(), "x.rlcareer"))).toEqual(
			{ ok: false, error: { code: "unknown-career", params: { id } } },
		);
	});

	it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
		"says why it could not write to a folder without permission",
		async () => {
			const { core, id } = played();
			const locked = join(outside(), "locked");
			mkdirSync(locked);
			chmodSync(locked, 0o555);
			try {
				expect(
					await exportCareer(core, id, join(locked, "x.rlcareer")),
				).toEqual({
					ok: false,
					error: { code: "export-failed", params: { reason: "read-only" } },
				});
			} finally {
				chmodSync(locked, 0o755);
			}
		},
	);
});

describe("the careers folder (#810)", () => {
	it("refuses to export into the careers folder", async () => {
		const { core, id } = played();
		expect(
			await exportCareer(core, id, join(folder(), "copy.rlcareer")),
		).toEqual({
			ok: false,
			error: { code: "export-failed", params: { reason: "careers-folder" } },
		});
	});

	it("removes the leftovers of an unfinished import when the core starts", () => {
		mkdirSync(folder(), { recursive: true });
		const leftover = join(
			folder(),
			"0b0e7c1e-2f43-4d3a-9a51-6f0e8f1c2d3b.sqlite.part",
		);
		writeFileSync(leftover, "half a career");
		host();
		expect(readdirSync(folder())).toEqual([]);
	});
});

describe("invalid export and import messages", () => {
	it.each([
		["a career that is not an id", "export", { career: "../x" }, "career"],
		["a number as the career", "export", { career: 7 }, "career"],
		["no path", "export", { path: undefined }, "path"],
		["a relative path", "export", { path: "x.rlcareer" }, "path"],
		["a number as the path", "import", { path: 7 }, "path"],
		["a relative import", "import", { path: "../x.rlcareer" }, "path"],
		["a path with a NUL", "import", { path: "/tmp/a\0b" }, "path"],
	])(
		"rejects %s without touching the folder",
		async (_case, op, change, path) => {
			const { core, id } = played();
			const before = readdirSync(folder()).sort();
			const message = {
				id: 1,
				op,
				career: id,
				path: join(outside(), "x.rlcareer"),
				...change,
			};
			expect((await core.handle(message)).result).toEqual({
				ok: false,
				error: { code: "invalid-command", params: { path } },
			});
			expect(readdirSync(folder()).sort()).toEqual(before);
			expect(readdirSync(outside())).toEqual([]);
		},
	);
});
