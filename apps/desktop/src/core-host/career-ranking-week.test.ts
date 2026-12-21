import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import {
	careerFolder,
	careerId,
	client,
	drafting,
	forge,
	player,
} from "./career.fixtures";

// Plan 51, P2 (#1733): once its Sunday is over, a career that stops there
// has the week's world ranking in its file, as its overview already shows
// the next week.

const { folder, host } = careerFolder();

/** The Monday that opens the week of `day` of `year`, as a season day. */
function mondayOf(year: number, day: number) {
	const weekday = new Date(Date.UTC(year, 0, 1 + day)).getUTCDay();
	return day - ((weekday + 6) % 7);
}

it("saves the ranking week a career paused after its Sunday", () => {
	const game = client(host({ league: 4 }));
	const id = careerId(game.send("career.create", forge));
	const { step } = player(forge.team);
	let last: number | undefined;
	for (let commands = 0; commands < 400; commands++) {
		const facts = step(game) ?? [];
		for (const fact of facts)
			if (fact.type === "competition.seriesRecorded") last = Number(fact.day);
		const { year, day } = game.query("season.overview", {}) as {
			year: number;
			day: number | null;
		};
		if (
			last === undefined ||
			day === null ||
			drafting(game) ||
			facts.some(({ type }) => type === "competition.seriesPending") ||
			mondayOf(year, day) === mondayOf(year, last)
		)
			continue;
		const db = new DatabaseSync(join(folder(), `${id}.sqlite`), {
			readOnly: true,
		});
		try {
			const weeks = db
				.prepare("SELECT DISTINCT week FROM projections_ranking_weeks")
				.all();
			expect(weeks).toHaveLength(1);
		} finally {
			db.close();
		}
		return;
	}
	throw new Error("The career never paused after a week");
});
