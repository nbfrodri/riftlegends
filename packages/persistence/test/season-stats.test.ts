import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { openCareer } from "../index";
import { created, tempDir } from "./toy";

// Plan 42, E6 (H5): the stats queries read the sums of one season with
// `WHERE`, every champion added up, and never the rows of other seasons,
// competitions or roles.

const dir = tempDir();
let files = 0;

type Row = {
	year: number;
	competition: string;
	player: string;
	role: string;
	champion: string;
	games: number;
	gold: number;
};

/** A career file whose projections hold `rows` and the teams of `teams`. */
function career(
	rows: readonly Row[],
	teams: readonly {
		year: number;
		competition: string;
		team: string;
		games: number;
	}[] = [],
) {
	const path = join(dir(), `career-${files++}.sqlite`);
	created(path).store.close();
	const db = new DatabaseSync(path);
	try {
		/** Inserts `values` into `table`, every other sum at 0. */
		const insert = (table: string, values: Record<string, string | number>) => {
			const columns = db
				.prepare(`SELECT name FROM pragma_table_info('${table}')`)
				.all()
				.map(({ name }) => String(name));
			db.prepare(
				`INSERT INTO ${table} (${columns.join(", ")})
				VALUES (${columns.map(() => "?").join(", ")})`,
			).run(...columns.map((column) => values[column] ?? 0));
		};
		for (const r of rows) insert("projections_players", r);
		for (const t of teams) insert("projections_teams", t);
	} finally {
		db.close();
	}
	return openCareer(path);
}

const row = (
	player: string,
	champion: string,
	games: number,
	{ year = 2027, competition = "LCK", role = "mid" } = {},
): Row => ({
	year,
	competition,
	player,
	role,
	champion,
	games,
	gold: games * 10_000,
});

describe("season stat sums (plan 42, H5)", () => {
	it("add up each player's champions in one season, competition and role", () => {
		const store = career([
			row("faker", "ahri", 3),
			row("faker", "azir", 5),
			row("chovy", "ahri", 4),
			row("faker", "ahri", 2, { competition: "Worlds" }),
			row("faker", "ahri", 7, { year: 2028 }),
		]);
		try {
			const sums = store.statSums(2027, { players: ["faker"] });
			expect(
				sums.map(({ league, player, role, games, gold }) => ({
					league,
					player,
					role,
					games,
					gold,
				})),
			).toEqual([
				{ league: "LCK", player: "faker", role: "mid", games: 8, gold: 80_000 },
				{
					league: "Worlds",
					player: "faker",
					role: "mid",
					games: 2,
					gold: 20_000,
				},
			]);
			expect(sums[0]).toHaveProperty("teamDamageTaken", 0);
			expect(sums[0]).not.toHaveProperty("champion");
			expect(sums[0]).not.toHaveProperty("rating");
		} finally {
			store.close();
		}
	});

	it("filter by competition and role", () => {
		const store = career([
			row("faker", "ahri", 3),
			row("chovy", "ahri", 4),
			row("zeus", "jax", 4, { role: "top" }),
			row("caps", "ahri", 9, { competition: "LEC" }),
		]);
		try {
			const mids = store.statSums(2027, { competition: "LCK", role: "mid" });
			expect(mids.map(({ player }) => player)).toEqual(["chovy", "faker"]);
			const lck = store.statSums(2027, { competition: "LCK" });
			expect(lck.map(({ player }) => player)).toEqual([
				"chovy",
				"faker",
				"zeus",
			]);
			expect(store.statSums(2026, { competition: "LCK" })).toEqual([]);
			expect(store.statSums(2027, { players: [] })).toEqual([]);
		} finally {
			store.close();
		}
	});

	it("never reads the rows of another season, competition or role", () => {
		// Rows this build would refuse: reading any of them throws.
		const store = career([
			row("faker", "ahri", 3),
			row("bad", "ahri", 3, { year: 2028, role: "not-a-role" }),
			row("bad", "ahri", 3, { competition: "LEC", role: "not-a-role" }),
			row("bad", "ahri", 3, { role: "not-a-role" }),
		]);
		try {
			expect(
				store.statSums(2027, { competition: "LCK", role: "mid" }),
			).toHaveLength(1);
			expect(store.statSums(2027, { players: ["faker"] })).toHaveLength(1);
			expect(() => store.statSums(2027, { competition: "LCK" })).toThrow();
		} finally {
			store.close();
		}
	});

	it("give the team sums of one season and competition", () => {
		const store = career(
			[],
			[
				{ year: 2027, competition: "LCK", team: "t1", games: 10 },
				{ year: 2027, competition: "LCK", team: "geng", games: 11 },
				{ year: 2027, competition: "Worlds", team: "t1", games: 5 },
				{ year: 2028, competition: "LCK", team: "t1", games: 3 },
			],
		);
		try {
			const teams = store.teamSums(2027, "LCK");
			expect(
				teams.map(({ league, team, games }) => ({ league, team, games })),
			).toEqual([
				{ league: "LCK", team: "geng", games: 11 },
				{ league: "LCK", team: "t1", games: 10 },
			]);
			expect(teams[0]).toHaveProperty("dragonGames", 0);
		} finally {
			store.close();
		}
	});
});
