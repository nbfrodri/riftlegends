import type { DatabaseSync } from "node:sqlite";
import type { MailCursor } from "@rift-legends/contracts";
import type { MailContext, MailRow, MailThread } from "@rift-legends/core";
import { z } from "zod";
import { factAt, position } from "./rows";

// The mail to read (plan 56; #2122): one row for each message that is over,
// with the positions of its facts, so that a page is found without reading the
// rest of the career. It has none of what the facts say.

export const MAIL_TABLE = `
CREATE TABLE projections_mail (
	id TEXT PRIMARY KEY,
	position INTEGER NOT NULL,
	row TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX mail_by_position ON projections_mail (position, id);
`;

const message = {
	id: z.string(),
	position: z.int(),
	kind: z.enum([
		"offers",
		"talks",
		"requests",
		"bench",
		"objective",
		"poached",
		"ending",
		"dilemma",
		"search",
	]),
	team: z.string().nullable(),
	news: z.int().nullable(),
	year: z.int(),
	day: z.int(),
};
const mailRow = z.strictObject({
	...message,
	facts: z.array(z.array(z.int())),
});
const mailThread = z.strictObject({
	...message,
	key: z.string(),
	matters: z.array(
		z.strictObject({
			of: z.string(),
			facts: z.array(z.int()),
			turn: z.enum(["user", "other", "over"]),
			last: z.string().optional(),
			clause: z.boolean().optional(),
			stage: z.enum(["says", "answers", "decides"]).optional(),
		}),
	),
	told: z.boolean(),
	saved: z.boolean(),
});

/** What the fold of the mail keeps between commands. */
export const mailContext = z.strictObject({
	team: z.string().nullable(),
	year: z.int(),
	day: z.int(),
	goals: z.int().nullable(),
	changed: z.record(z.string(), z.int()),
	moved: z.strictObject({ person: z.string(), day: z.int() }).nullable(),
	threads: z.array(mailThread),
}) satisfies z.ZodType<MailContext>;

/** Writes the messages that are over now, and takes those open again away. */
export function saveMail(
	db: DatabaseSync,
	rows: readonly MailRow[],
	gone: readonly string[],
) {
	if (gone.length) {
		const remove = db.prepare("DELETE FROM projections_mail WHERE id = ?");
		for (const id of gone) remove.run(id);
	}
	if (!rows.length) return;
	const write = db.prepare(
		`INSERT INTO projections_mail (id, position, row) VALUES (?, ?, ?)
		ON CONFLICT (id) DO UPDATE SET position = excluded.position, row = excluded.row`,
	);
	for (const row of rows) write.run(row.id, row.position, JSON.stringify(row));
}

const mailOf = ({ row }: Record<string, unknown>): MailRow =>
	mailRow.parse(JSON.parse(String(row)));

/** Every message that is over, the oldest first. */
export const readMail = (db: DatabaseSync): MailRow[] =>
	db
		.prepare("SELECT row FROM projections_mail ORDER BY position, id")
		.all()
		.map(mailOf);

/** The `count` messages before `before`, or the last ones, the newest first. */
export const readMailRows = (
	db: DatabaseSync,
	before: MailCursor | undefined,
	count: number,
): MailRow[] =>
	db
		.prepare(
			`SELECT row FROM projections_mail WHERE (position, id) < (?, ?)
			ORDER BY position DESC, id DESC LIMIT ?`,
		)
		.all(before?.position ?? Number.MAX_SAFE_INTEGER, before?.id ?? "", count)
		.map(mailOf);

/** The messages of the season that may go on. */
export function readMailThreads(db: DatabaseSync): readonly MailThread[] {
	const row = db
		.prepare("SELECT context ->> '$.mail' AS mail FROM projections_meta")
		.get();
	return typeof row?.mail === "string"
		? mailContext.parse(JSON.parse(row.mail)).threads
		: [];
}

/** The facts at `positions`, each found by its key. */
export function readFactsAt(db: DatabaseSync, positions: readonly number[]) {
	const read = db.prepare(
		"SELECT position, fact FROM facts WHERE position = ?",
	);
	return positions.flatMap((at) => {
		const row = read.get(at);
		return row ? [factAt(row)] : [];
	});
}

/** The first fact of `week` of `year`, or of the next week with any. */
export function readWeekStart(db: DatabaseSync, year: number, week: number) {
	const row = db
		.prepare(
			`SELECT position FROM projections_weeks WHERE year = ? AND week >= ?
			ORDER BY week LIMIT 1`,
		)
		.get(year, week);
	return row && position.parse(row).position;
}
