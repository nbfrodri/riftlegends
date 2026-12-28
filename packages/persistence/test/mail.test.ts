import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type Fact, projectFacts } from "@rift-legends/core";
import * as fc from "fast-check";
import { beforeAll, expect, it } from "vitest";
import {
	busyMarket,
	marketSteps,
	takeStep,
} from "../../core/career/market-steps.fixtures";
import { type CommandRecord, createCareer, openCareer } from "../index";
import { readProjections } from "../projection-reads";
import { content, meta, peek, tempDir } from "./toy";

// Plan 56, G2 and G5 (#2122) with a real file: the messages each save writes
// are the ones a fold of every fact gives, and a page is found by position.

const dir = tempDir();
let files = 0;
let log: Fact[] = [];

beforeAll(async () => {
	const game = busyMarket();
	for (const steps of await fc.sample(marketSteps, { numRuns: 12, seed: 5 }))
		for (const next of steps) takeStep(game, next);
	// Turned down after asking for more, and offered again: open once more.
	const offerId = "market-2026-0-forge-breakwater-sub";
	const answer = { type: "market.offerAnswered", offerId, by: "player" };
	const offers = [1, 2, 3].map((round) => ({
		...{ type: "market.offerMade", offerId, from: "forge", to: "breakwater" },
		...{ player: "breakwater-sub", kind: "transfer", round },
		...{ fee: 9, salary: 9, years: 1, buyout: 9 },
	}));
	const again = [
		...[offers[0], { ...answer, answer: "counter", ask: 10 }],
		...[offers[1], { ...answer, answer: "reject" }, offers[2]],
	];
	const benches = Array.from({ length: 12 }, (_, i) => `bench-${i}`);
	const facts = [
		...game.told,
		...again,
		...benches.map((offerId) => ({
			...{ type: "career.offerReceived", offerId, team: "shoal" },
			...{ expires: 40, kind: "vacancy" },
		})),
		...benches.map((offerId) => ({ type: "career.offerDeclined", offerId })),
	];
	log = facts.map((fact, position) => ({ ...fact, position })) as Fact[];
}, 60_000);

const record = (facts: readonly Fact[]): CommandRecord => {
	const [first] = facts;
	if (!first) throw new Error("A command with no facts");
	return {
		position: first.position + facts.length,
		state: "{}",
		gameDate: "2026-01-01",
		last: { expectedPosition: first.position, key: "", facts },
	};
};

/** The career saved `size` facts at a time. */
function save(size: number) {
	const path = join(dir(), `mail-${files++}.sqlite`);
	const [first = [], ...rest] = Array.from(
		{ length: Math.ceil(log.length / size) },
		(_, i) => log.slice(i * size, (i + 1) * size),
	);
	const store = createCareer(path, { meta, content, record: record(first) });
	for (const facts of rest) store.save(record(facts));
	store.close();
	return path;
}

const read = (path: string) => {
	const store = openCareer(path);
	try {
		const { mail } = peek(path, readProjections);
		return {
			mail,
			threads: store.mailThreads(),
			pages: [store.mailRows(undefined, 5), store.mailRows(mail.at(-5), 5)],
		};
	} finally {
		store.close();
	}
};

it.each([1, 12, 40, 1_000])("saves the messages %i facts at a time", (size) => {
	const whole = projectFacts(null, log).rows.mail;
	expect(whole.length).toBeGreaterThan(10);
	const path = save(size);
	const saved = read(path);
	const ids = saved.mail.map(({ id }) => id).join(" ");
	expect(ids).not.toContain("breakwater-sub");
	expect(saved.mail).toEqual(whole);
	const newest = [...whole].reverse();
	expect(saved.pages).toEqual([newest.slice(0, 5), newest.slice(5, 10)]);
	const db = new DatabaseSync(path);
	db.exec("DROP TABLE projections_mail");
	db.close();
	expect(read(path)).toEqual(saved);
});

it("finds a page by its position", () => {
	const plan = peek(save(1_000), (db) =>
		db
			.prepare(
				`EXPLAIN QUERY PLAN SELECT row FROM projections_mail
				WHERE (position, id) < (9, 'a')
				ORDER BY position DESC, id DESC LIMIT 31`,
			)
			.all(),
	);
	expect(plan.map(({ detail }) => detail)).toEqual([
		expect.stringMatching(/^SEARCH .* USING .*INDEX mail_by_position/),
	]);
});
