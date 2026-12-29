import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
	type CareerNews,
	type NewsWeekRef,
	newsSeasonView,
	newsView,
} from "@rift-legends/contracts";
import { createI18n, newsText } from "@rift-legends/i18n";
import { describe, expect, it, vi } from "vitest";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	forge,
	player,
	restUntilSeries,
} from "./career.fixtures";

// Plan 22 (#2043): the host tells the news of a week, the same once the career
// is reopened (C1), without reading the rest of its facts.

const hosts = careerFolder();

const newsOf = (game: Client, at?: NewsWeekRef) =>
	game.query("career.news", at ? { at } : {}) as unknown as CareerNews | null;

const everyWeek = (game: Client) =>
	(newsOf(game)?.weeks ?? []).map((at) => newsView.parse(newsOf(game, at)));

/** A career played to the end of its season, and closed. */
function played() {
	const core = hosts.host({ league: 4 });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	// The career starts on the 1st of January, and that week is not over (#1741).
	expect(newsOf(game)).toBeNull();
	// The preseason, which nothing has happened in yet.
	restUntilSeries(game);
	expect(newsOf(game)).toMatchObject({ week: 0, items: [], notice: null });
	const { step } = player("forge");
	while (step(game)) {}
	const weeks = everyWeek(game);
	core.close();
	return { id, weeks };
}

function reopened(id: string) {
	const game = client(hosts.host({ packaged: false }));
	game.send("career.load", { id });
	return game;
}

describe("the news of a career", () => {
	let weeks: CareerNews[] = [];

	it("tells every week the same when reopened (C1)", () => {
		const career = played();
		weeks = career.weeks;
		const classes = weeks.flatMap(({ items }) => items.map((i) => i.class));
		expect(classes).toContain("title");
		expect(classes).toContain("awards");
		const game = reopened(career.id);
		expect(everyWeek(game)).toEqual(weeks);
		// A final is drawn with someone of each club.
		const figures = weeks.flatMap(({ items }) => items.map((i) => i.figure));
		const final = figures.find((figure) => figure?.kind === "series");
		expect(final?.sides.map(({ player }) => typeof player)).toEqual([
			"string",
			"string",
		]);
		// The line of the season weighs the same weeks.
		const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
		const season = game.query("career.newsSeason", {});
		const reads = prepare.mock.calls.map(([sql]) => sql);
		prepare.mockRestore();
		const { weeks: line } = newsSeasonView.parse(season);
		expect(line).toEqual(
			weeks.map(({ week, monday, items }) => ({
				week,
				monday,
				weight: items.reduce((sum, item) => sum + item.importance, 0),
			})),
		);
		expect(
			["trajectory", "honours"].map(
				(table) =>
					reads.filter((sql) => sql.includes(`FROM projections_${table} ORDER`))
						.length,
			),
		).toEqual([1, 1]);
	}, 60_000);

	it("reads only the facts of its week", () => {
		const career = played();
		const last = career.weeks.at(-1);
		if (!last) throw new Error("no news");
		const game = reopened(career.id);
		const db = new DatabaseSync(join(hosts.folder(), `${career.id}.sqlite`));
		const { changes } = db
			.prepare(
				`UPDATE facts SET fact = 'unreadable' WHERE position <
				(SELECT position FROM projections_weeks WHERE year = ? AND week = ?)`,
			)
			.run(last.year, last.week);
		db.close();
		expect(changes).toBeGreaterThan(0);
		expect(newsOf(game)).toEqual(last);
	}, 60_000);

	it.each(["es", "en"])("has a text in %s for all it tells", async (locale) => {
		const { t } = await createI18n(locale);
		const same = (id: string) => id;
		const names = {
			team: same,
			player: same,
			staff: same,
			competition: same,
			money: String,
		};
		expect(weeks.length).toBeGreaterThan(0);
		for (const item of weeks.flatMap(({ items }) => items)) {
			const { title, detail } = newsText(t, item, names, locale);
			expect(`${title} ${detail}`).toMatch(/^[^{}]+$/);
			expect(title).not.toBe("");
		}
	});
});
