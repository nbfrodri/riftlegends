import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { saveSeason } from "@rift-legends/core";
import { beforeAll, describe, expect, it } from "vitest";
import {
	otherSeed,
	quickYear,
	type RunningSeason,
} from "../../../../packages/core/competition/quick-season.fixtures";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	type Fact,
} from "./career.fixtures";

// #1927: a career saved by another build with a draw already made goes on
// with that draw, although this build draws other numbers from the same seed
// (here, another seed). Real SQLite files and the real formats; the season up
// to that day is made up, and its next days are played for real.

const { folder, host } = careerFolder();
const fileOf = (id: string) => join(folder(), `${id}.sqlite`);
const SEED = 42;
const DRAWN = [
	["first-stand", "groupA"],
	["msi", "bracket"],
	["worlds", "playin"],
	["worlds", "knockout"],
] as const;

let days: readonly RunningSeason[];
beforeAll(() => {
	days = quickYear(SEED);
}, 60_000);

/** The first day after a series of the stage was played, still open. */
function halfPlayed(competition: string, stage: string) {
	const key = JSON.stringify([competition, stage]);
	const season = days.find((day) => {
		const progress = day.stages.get(key);
		return progress && !progress.done && progress.played.length > 0;
	});
	const progress = season?.stages.get(key);
	if (!season || !progress) throw new Error(`${key} is never half played`);
	return { key, season, progress };
}

/** Puts `season` in the career's file, as a build with older rules saved it. */
function saveAs(id: string, season: RunningSeason) {
	const { state, series } = saveSeason({ season });
	const db = new DatabaseSync(fileOf(id));
	try {
		const row = db.prepare("SELECT state FROM state").get() as {
			state: string;
		};
		const career = JSON.parse(row.state);
		career.versions.sim -= 1;
		career.season = JSON.parse(state);
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(career));
		db.prepare("UPDATE meta SET sim_version = sim_version - 1").run();
		const insert = db.prepare("INSERT INTO series (id, record) VALUES (?, ?)");
		for (const { id: serie, record } of series) insert.run(serie, record);
	} finally {
		db.close();
	}
}

const bracketOf = (game: Client, competition: string, stage: string) =>
	game.query("competition.bracket", { competition, stage }) as {
		draw: unknown;
		matches: {
			id: string;
			round: number;
			teamA: string | null;
			teamB: string | null;
			winner: string | null;
		}[];
	};

describe("a career with a draw made by another build", {
	timeout: 60_000,
}, () => {
	it.each(DRAWN)(
		"plays on the open %s %s with its draw",
		(competition, stage) => {
			const { key, season, progress } = halfPlayed(competition, stage);
			const team = [...season.graph.teams.keys()].find(
				(id) => !progress.standings.rows.some((row) => row.team === id),
			) as string;
			const core = host({ real: true });
			const id = careerId(
				client(core).send("career.create", {
					team,
					content: "real",
					seed: SEED,
					name: "Draw",
					ironman: false,
				}),
			);
			core.close();
			saveAs(id, { ...otherSeed(season, key), humanTeam: team });

			const game = client(host({ packaged: false }));
			const loaded = game.attempt("career.load", { id });
			expect(loaded).toMatchObject({
				ok: true,
				facts: [{ type: "career.upgraded" }],
			});
			const before = bracketOf(game, competition, stage);
			expect(before.draw).toMatchObject({ tiers: progress.draw?.tiers });
			const opening = ({ matches }: typeof before) =>
				matches
					.filter(({ id: match }) => match.startsWith("U1-"))
					.map(({ id: match, teamA, teamB }) => [match, teamA, teamB]);

			const facts: Fact[] = [];
			const { day } = game.query("season.overview", {}) as { day: number };
			facts.push(...game.send("season.playDay", { day }));
			expect(
				facts.filter(({ type }) => type === "competition.seriesRecorded")
					.length,
			).toBeGreaterThan(0);
			expect(facts.map(({ type }) => type)).not.toContain("competition.drawn");
			const after = bracketOf(game, competition, stage);
			expect(after.draw).toEqual(before.draw);
			expect(opening(after)).toEqual(opening(before));
		},
	);
});
