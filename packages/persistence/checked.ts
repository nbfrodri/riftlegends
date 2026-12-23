import { createHash, type Hash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { CLOSED_SEASON_CHECK, closedSeasonOf } from "@rift-legends/contracts";
import { z } from "zod";

// The closed seasons whose series rows the host already checked (#1966). Their
// rows never change, so opening a career compares their digest with the one of
// the rows it accepted, instead of reading and checking every record again.
// The digests are a cache like the projections: they need no migration, and
// a rebuild, an export or an import drops them with the other tables.

const checkedRow = z.object({ year: z.int(), digest: z.string() });
const rawSeries = z.object({
	id: z.string(),
	record: z.instanceof(Uint8Array),
});

/**
 * The digest of each closed season's rows: ids and records, in their order.
 * The records are hashed as the file has them, without making text of them.
 */
export function closedSeasonDigests(db: DatabaseSync) {
	const hashes = new Map<number, Hash>();
	const rows = db.prepare(
		`SELECT id, CAST(record AS BLOB) AS record FROM series
		WHERE id GLOB '[0-9]*:*' ORDER BY rowid`,
	);
	for (const row of rows.iterate()) {
		const { id, record } = rawSeries.parse(row);
		const year = closedSeasonOf(id);
		if (year === undefined) continue;
		let hash = hashes.get(year);
		if (!hash) {
			hash = createHash("sha256");
			hashes.set(year, hash);
		}
		// The lengths keep a row from passing for two.
		hash.update(`${id.length}:${record.byteLength}:${id}`).update(record);
	}
	return new Map([...hashes].map(([year, hash]) => [year, hash.digest("hex")]));
}

const hasTable = (db: DatabaseSync) =>
	db
		.prepare(
			"SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'projections_checked'",
		)
		.get() !== undefined;

/** The years of `digests` this version of the check already accepted. */
export function readChecked(
	db: DatabaseSync,
	digests: ReadonlyMap<number, string>,
): ReadonlySet<number> {
	if (!digests.size || !hasTable(db)) return new Set();
	return new Set(
		db
			.prepare("SELECT year, digest FROM projections_checked WHERE version = ?")
			.all(CLOSED_SEASON_CHECK)
			.map((row) => checkedRow.parse(row))
			.filter(({ year, digest }) => digests.get(year) === digest)
			.map(({ year }) => year),
	);
}

/** Keeps `digests` as checked, in the caller's transaction. */
export function writeChecked(
	db: DatabaseSync,
	digests: ReadonlyMap<number, string>,
) {
	db.exec(`CREATE TABLE IF NOT EXISTS projections_checked (
		year INTEGER PRIMARY KEY,
		version INTEGER NOT NULL,
		digest TEXT NOT NULL
	) STRICT`);
	const insert = db.prepare(
		"INSERT OR REPLACE INTO projections_checked VALUES (?, ?, ?)",
	);
	for (const [year, digest] of digests)
		insert.run(year, CLOSED_SEASON_CHECK, digest);
}
