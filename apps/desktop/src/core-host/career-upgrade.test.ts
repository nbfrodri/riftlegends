import { chmodSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA_VERSION } from "@rift-legends/persistence";
import { describe, expect, it } from "vitest";
import {
	type Client,
	careerFolder,
	client,
	type Fact,
	forge,
	player,
} from "./career.fixtures";

// Plan 13, P7 and P8 (#730): a career saved with other rules loads and goes on
// with this build's, after a `career.upgraded` fact; old facts are not touched.
// A career newer than the app is not opened. Real SQLite files.

const hosts = careerFolder();
const { folder, host } = hosts;

const fileOf = (id: string) => join(folder(), `${id}.sqlite`);

/** A career with a few commands played; its host is closed, as on quitting. */
function savedCareer() {
	const core = host();
	const game = client(core);
	const created = game.send("career.create", forge);
	const first = created[0] as Fact & { id: string; simVersion: number };
	const play = player(forge.team);
	while (game.position() < 40) play.step(game);
	core.close();
	return { id: first.id, sim: first.simVersion, position: game.position() };
}

/** Rewrites the file as a build with the rules `sim` would have saved it. */
function saveWithRules(id: string, sim: number) {
	const db = new DatabaseSync(fileOf(id));
	try {
		const { state } = db.prepare("SELECT state FROM state").get() as {
			state: string;
		};
		const career = JSON.parse(state);
		career.versions.sim = sim;
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(career));
		db.prepare("UPDATE meta SET sim_version = ?").run(sim);
	} finally {
		db.close();
	}
}

const rows = (id: string, sql: string) => {
	const db = new DatabaseSync(fileOf(id), { readOnly: true });
	try {
		return JSON.parse(JSON.stringify(db.prepare(sql).all()));
	} finally {
		db.close();
	}
};

const factRows = (id: string) =>
	rows(id, "SELECT position, type, fact FROM facts ORDER BY position");

const savedSim = (id: string) => ({
	meta: rows(id, "SELECT sim_version FROM meta")[0].sim_version,
	state: JSON.parse(rows(id, "SELECT state FROM state")[0].state).versions.sim,
});

/** Loads the career on a new host, closed after the test. */
function load(id: string) {
	const core = host({ packaged: false });
	const game = client(core);
	return { core, game, loaded: game.attempt("career.load", { id }) };
}

const upgraded = (position: number, from: number, to: number) => ({
	type: "career.upgraded",
	position,
	fromSimVersion: from,
	simVersion: to,
	gameVersion: "0.1.0-test",
});

describe("a career saved with other rules (P8)", () => {
	it("goes on with this build's rules after recording the upgrade", () => {
		const { id, sim, position } = savedCareer();
		saveWithRules(id, sim - 2);
		const before = factRows(id);

		const { core, game, loaded } = load(id);
		expect(loaded).toEqual({
			ok: true,
			position: position + 1,
			facts: [upgraded(position, sim - 2, sim)],
		});
		expect(factRows(id).slice(0, position)).toEqual(before);
		expect(factRows(id)).toHaveLength(position + 1);
		expect(savedSim(id)).toEqual({ meta: sim, state: sim });

		// The career goes on, and loading it again upgrades nothing.
		const play = player(forge.team);
		for (let step = 0; step < 3; step++) play.step(game);
		core.close();
		const again = load(id).loaded;
		expect(again).toEqual({ ok: true, position: game.position(), facts: [] });
	});

	it("records each upgrade when there are two in a row", () => {
		const { id, sim, position } = savedCareer();
		saveWithRules(id, sim - 2);
		load(id).core.close();
		saveWithRules(id, sim - 1);

		const { loaded } = load(id);
		expect(loaded).toEqual({
			ok: true,
			position: position + 2,
			facts: [upgraded(position + 1, sim - 1, sim)],
		});
		expect(
			factRows(id)
				.slice(position)
				.map(({ fact }: { fact: string }) => JSON.parse(fact)),
		).toEqual([
			upgraded(position, sim - 2, sim),
			upgraded(position + 1, sim - 1, sim),
		]);
	});

	// #1160: a disk that cannot take the copy before the upgrade is
	// `save-failed`, as for any other save, and the next load tries again.
	it.runIf(process.platform !== "win32")(
		"answers save-failed when the copy before the upgrade cannot be written",
		() => {
			const { id, sim, position } = savedCareer();
			saveWithRules(id, sim - 2);
			const backups = join(folder(), "backups");
			mkdirSync(backups, { recursive: true });
			chmodSync(backups, 0o555);
			let failed: ReturnType<typeof load>;
			try {
				failed = load(id);
			} finally {
				chmodSync(backups, 0o755);
			}
			expect(failed.loaded).toEqual({
				ok: false,
				error: { code: "save-failed", params: { reason: "read-only" } },
			});
			expect(failed.game.attempt("career.load", { id })).toEqual({
				ok: true,
				position: position + 1,
				facts: [upgraded(position, sim - 2, sim)],
			});
		},
	);
});

describe("a career newer than the app (P7, P8)", () => {
	const refused = (id: string) => {
		const bytes = readFileSync(fileOf(id));
		const { game, loaded } = load(id);
		expect(loaded).toEqual({
			ok: false,
			error: { code: "career-too-new", params: {} },
		});
		expect(readFileSync(fileOf(id))).toEqual(bytes);
		return game;
	};

	it("is not opened when its schema is newer, and nothing is written", () => {
		const { id } = savedCareer();
		const db = new DatabaseSync(fileOf(id));
		db.exec(`UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`);
		db.close();
		const game: Client = refused(id);
		expect(game.position()).toBe(0);
	});

	it("is not opened when its rules are newer, and nothing is written", () => {
		const { id, sim } = savedCareer();
		saveWithRules(id, sim + 1);
		const game: Client = refused(id);
		expect(game.position()).toBe(0);
		expect(game.ask("season.overview", {})).toMatchObject({ ok: true });
	});
});
