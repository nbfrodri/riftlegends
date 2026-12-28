import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
	type KeptMail,
	keptMail,
	type MailCursor,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	forge,
	player,
} from "./career.fixtures";

// Plan 56, G2, G3 and G5 (#2122): the host tells the mail to read, the same
// once the career is reopened, from only the facts of its messages.

const hosts = careerFolder();

const mailOf = (game: Client, before?: MailCursor): KeptMail =>
	keptMail.parse(game.query("career.keptMail", before ? { before } : {}));

/** Every page of the mail. */
function everyPage(game: Client) {
	const pages = [mailOf(game)];
	for (let { next } = pages[0] as KeptMail; next; ) {
		const page = mailOf(game, next);
		pages.push(page);
		next = page.next;
	}
	return pages;
}

function reopened(id: string) {
	const game = client(hosts.host({ packaged: false }));
	game.send("career.load", { id });
	return game;
}

const edit = (id: string, sql: string) => {
	const db = new DatabaseSync(join(hosts.folder(), `${id}.sqlite`));
	try {
		db.exec(sql);
	} finally {
		db.close();
	}
};

/** A career played to the end of its season, closed, and its mail. */
function played(days = Infinity) {
	const core = hosts.host({ league: 4 });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	expect(mailOf(game)).toMatchObject({ messages: [], next: null });
	const { step } = player("forge");
	for (let day = 0; day < days && step(game); day++);
	const pages = everyPage(game);
	core.close();
	return { id, pages };
}

describe("the mail to read of a career", () => {
	it("is the same when reopened and when its caches are rebuilt (G2)", () => {
		const { id, pages } = played();
		const kinds = pages.flatMap(({ messages }) => messages.map((m) => m.kind));
		expect(kinds).toContain("objective");
		expect(everyPage(reopened(id))).toEqual(pages);
	}, 60_000);

	it("is the same rebuilt in the middle of a season (G2)", () => {
		const { id, pages } = played(8);
		// As a career of a version without the mail (G3).
		edit(
			id,
			`DROP TABLE projections_mail;
			UPDATE projections_meta SET version = 9,
				context = json_remove(context, '$.mail');`,
		);
		expect(everyPage(reopened(id))).toEqual(pages);
	}, 60_000);

	it("reads only the facts of its messages (G5)", () => {
		const { id, pages } = played();
		const game = reopened(id);
		edit(
			id,
			`UPDATE facts SET fact = 'unreadable' WHERE position NOT IN (
				SELECT position.value FROM projections_mail AS mail,
				json_each(mail.row, '$.facts') AS matter,
				json_each(matter.value) AS position)`,
		);
		expect(everyPage(game)).toEqual(pages);
	}, 60_000);

	it("skips a message whose facts another version wrote (G3)", () => {
		const { id, pages } = played();
		edit(
			id,
			`UPDATE facts SET fact = json_set(fact, '$.met', 'perhaps')
			WHERE type = 'career.objectiveResolved'`,
		);
		const read = everyPage(reopened(id)).flatMap(({ messages }) => messages);
		expect(read).toEqual(
			pages
				.flatMap(({ messages }) => messages)
				.filter(({ kind }) => kind !== "objective"),
		);
	}, 60_000);
});
