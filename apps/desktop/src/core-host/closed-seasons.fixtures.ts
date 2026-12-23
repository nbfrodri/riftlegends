import { DatabaseSync } from "node:sqlite";

/**
 * Puts `count` closed seasons before the one in play of the career at `path`:
 * each repeats its facts and its series under an earlier year, as if it had
 * been played, so a long career costs one season to make (#1966). Opening the
 * career folds its facts again.
 */
export function addClosedSeasons(path: string, count: number) {
	const db = new DatabaseSync(path);
	const sqlNumber = (sql: string) => {
		const [value] = Object.values(db.prepare(sql).get() ?? {});
		if (typeof value !== "number") throw new Error(`No number from ${sql}`);
		return value;
	};
	try {
		const facts = sqlNumber("SELECT position FROM state");
		const year = sqlNumber(
			"SELECT json_extract(fact, '$.year') FROM facts WHERE type = 'season.created'",
		);
		db.exec("BEGIN");
		const shift = db.prepare(
			`UPDATE facts SET position = position + :by,
			fact = json_set(fact, '$.position', position + :by)`,
		);
		shift.run({ by: count * facts });
		const copyFacts = db.prepare(
			`INSERT INTO facts SELECT position - :back, type,
			CASE type WHEN 'season.created'
			THEN json_set(fact, '$.position', position - :back, '$.year', :year)
			ELSE json_set(fact, '$.position', position - :back) END
			FROM facts WHERE position >= :from ORDER BY position`,
		);
		const copySeries = db.prepare(
			`INSERT INTO series SELECT ? || id, record FROM series
			WHERE id NOT GLOB '[0-9]*:*' ORDER BY rowid`,
		);
		for (let ago = count; ago > 0; ago--) {
			copyFacts.run({
				back: ago * facts,
				year: year - ago,
				from: count * facts,
			});
			copySeries.run(`${year - ago}:`);
		}
		db.prepare(
			"UPDATE state SET position = position + :by, last_expected = last_expected + :by",
		).run({ by: count * facts });
		db.exec("UPDATE projections_meta SET version = 0");
		db.exec("COMMIT");
	} finally {
		db.close();
	}
}
