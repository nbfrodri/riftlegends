import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
	type CareerNews,
	type NewsWeekRef,
	newsSeasonView,
	newsView,
} from "@rift-legends/contracts";
import { createI18n, newsText } from "@rift-legends/i18n";
import { describe, expect, it } from "vitest";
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
		const { weeks: line } = newsSeasonView.parse(
			game.query("career.newsSeason", {}),
		);
		expect(line).toEqual(
			weeks.map(({ week, monday, items }) => ({
				week,
				monday,
				weight: items.reduce((sum, item) => sum + item.importance, 0),
			})),
		);
	}, 60_000);

	it("reads only the facts of its week and the games of its series", () => {
		const career = played();
		const last = career.weeks.at(-1);
		if (!last) throw new Error("no news");
		const game = reopened(career.id);
		const db = new DatabaseSync(join(hosts.folder(), `${career.id}.sqlite`));
		const { changes } = db
			.prepare(
				// The week starts as its first series is recorded, after its games.
				`WITH week AS (SELECT position AS start FROM projections_weeks
				WHERE year = ? AND week = ?)
				UPDATE facts SET fact = 'unreadable'
				WHERE position < (SELECT start FROM week) AND NOT (
					type = 'match.ended' AND position > (SELECT MAX(position) FROM facts
					WHERE type = 'competition.seriesRecorded'
					AND position < (SELECT start FROM week)))`,
			)
			.run(last.year, last.week);
		db.close();
		expect(changes).toBeGreaterThan(0);
		expect(newsOf(game)).toEqual(last);
	}, 60_000);

	it("lets no class take over in three seasons (#2081)", () => {
		const told = [forge.seed, 101, 202].flatMap((seed) => {
			const game = client(hosts.host({ league: 4 }));
			game.send("career.create", { ...forge, seed });
			const { step } = player(forge.team, 3);
			while (step(game)) {}
			return everyWeek(game).map(({ items }) => items.map((i) => i.class));
		});
		// The team of the week is filler: once a week, and it leads only the weeks
		// with nothing else. How many those are is up to the league, not to it.
		expect(told.flat()).toContain("weekly");
		expect(
			told.filter(([lead, ...rest]) => lead === "weekly" && rest.length > 0),
		).toEqual([]);
		expect(
			told.filter((week) => week.filter((c) => c === "weekly").length > 1),
		).toEqual([]);
		const rest = told.flat().filter((one) => one !== "weekly");
		const most = Math.max(
			...rest.map((one) => rest.filter((other) => other === one).length),
		);
		expect(most).toBeLessThanOrEqual(rest.length / 2);
	}, 120_000);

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
