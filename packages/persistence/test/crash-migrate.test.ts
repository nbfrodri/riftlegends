import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { careerLibrary, SCHEMA_VERSION } from "../index";
import { arm, disarm } from "./crash";
import { writeFrozen } from "./toy";

// #975: a process killed while a build migrates a career of an earlier schema
// leaves it as it was, or migrated whole (P7). A migrated career has its safety
// copy, the career as it was; until then the copy it had stays (#2070). Each frozen
// career of `fixtures` is opened with an image before every write.

vi.mock("node:sqlite", async (importOriginal) =>
	(await import("./crash")).hookSqlite(await importOriginal()),
);
vi.mock("node:fs", async (importOriginal) =>
	(await import("./crash")).hookFs(await importOriginal()),
);
vi.mock("node:fs/promises", async (importOriginal) =>
	(await import("./crash")).hookFsPromises(await importOriginal()),
);

const fixtures = join(import.meta.dirname, "fixtures");
const frozen = readdirSync(fixtures)
	.filter((name) => /^schema-v\d+\.sql$/.test(name))
	.sort();

/** What of a career a migration may change, and what it never does. */
function read(path: string) {
	const db = new DatabaseSync(path);
	try {
		const check = db.prepare("PRAGMA quick_check").all();
		return {
			ok: check.length === 1 && check[0]?.quick_check === "ok",
			version: Number(
				db.prepare("SELECT schema_version FROM meta").get()?.schema_version,
			),
			facts: JSON.stringify(
				db.prepare("SELECT * FROM facts ORDER BY position").all(),
			),
			series: JSON.stringify(db.prepare("SELECT * FROM series").all()),
			gameDate: db.prepare("SELECT game_date FROM meta").get()?.game_date,
			position: db.prepare("SELECT position FROM state").get()?.position,
			state: db.prepare("SELECT state FROM state").get()?.state,
			content: db.prepare("SELECT json FROM content").get()?.json,
		};
	} finally {
		db.close();
	}
}

describe("a career killed while it is migrated (#975)", () => {
	it("keeps the frozen careers of earlier schemas", () => {
		expect(frozen.length).toBeGreaterThanOrEqual(SCHEMA_VERSION - 1);
	});

	it.each(frozen)(
		"%s is as it was or whole wherever the process dies",
		async (name) => {
			const root = mkdtempSync(join(tmpdir(), "rift-crash-migrate-"));
			const into = mkdtempSync(join(tmpdir(), "rift-crash-"));
			try {
				const careers = join(root, "careers");
				mkdirSync(careers);
				const path = writeFrozen(join(careers, "c1.sqlite"), name);
				const was = read(path);
				// The copy of an earlier migration, which only a whole one replaces.
				const copies = join(careers, "backups", "c1");
				mkdirSync(copies, { recursive: true });
				const earlier = writeFrozen(
					join(copies, "safety-migrate.sqlite"),
					name,
				);
				const mark = new DatabaseSync(earlier);
				mark.exec("UPDATE meta SET game_date = '2000-01-01'");
				mark.close();
				expect(was.version).toBeLessThan(SCHEMA_VERSION);

				const migrated = careerLibrary(careers);
				arm(root, into, () => undefined);
				try {
					migrated.open("c1").close();
				} finally {
					// Disarmed below, with the images.
				}
				const images = disarm<undefined>();
				// Its copy is compressed later: `crash.test.ts` kills that.
				await migrated.settled();
				expect(images.length).toBeGreaterThan(0);

				// Every image is the career as it was, or migrated whole, and its
				// safety copy, if there is one, is the career as it was.
				for (const { dir } of images) {
					const file = join(dir, "careers", "c1.sqlite");
					const now = read(file);
					expect(now.ok).toBe(true);
					expect(now.facts).toBe(was.facts);
					expect(now.series).toBe(was.series);
					expect(now.position).toBe(was.position);
					if (now.version === was.version) {
						expect(now.state).toBe(was.state);
						expect(now.content).toBe(was.content);
					} else expect(now.version).toBe(SCHEMA_VERSION);
					const copy = join(
						dir,
						"careers",
						"backups",
						"c1",
						"safety-migrate.sqlite",
					);
					// There is always one, and a migrated career has its own.
					const { gameDate, ...copied } = read(copy);
					const { gameDate: date, ...career } = was;
					expect(copied).toEqual(career);
					if (now.version !== was.version) expect(gameDate).toBe(date);
				}

				// Opening a few of them, picked at random, finishes the migration.
				await fc.assert(
					fc.property(fc.nat(images.length - 1), (at) => {
						const image = images[at];
						if (!image) throw new Error("no image");
						const library = careerLibrary(join(image.dir, "careers"));
						const [entry] = library.list();
						// Not yet migrated, it is listed as one to upgrade.
						expect(entry?.id).toBe("c1");
						expect(["ok", "upgrade"]).toContain(entry?.status);
						const store = library.open("c1");
						const loaded = store.load();
						store.close();
						expect(loaded.meta.schemaVersion).toBe(SCHEMA_VERSION);
						expect(loaded.position).toBe(was.position);
					}),
					{ numRuns: 4 },
				);
			} finally {
				disarm();
				await rm(root, { recursive: true, force: true, maxRetries: 10 });
				await rm(into, { recursive: true, force: true, maxRetries: 10 });
			}
		},
		120_000,
	);
});
