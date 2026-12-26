import type { RealHonours } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { SCALE } from "../math/fixed";
import type { Career } from "./career";
import { careerCore } from "./career.fixtures";
import type { CareerRows } from "./player-record";
import { knownSquads, squadPopularity } from "./squad-popularity";

// Plan 30, fans and prestige, A7 (#2017): how well known each club's squad is,
// which moves its fans.

const created = (() => {
	const game = careerCore();
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const { career } = game.session().state;
	if (!career?.season.season) throw new Error("no career");
	return career;
})();
const YEAR = created.season.season?.year ?? 0;
const [league = ""] = created.season.season?.graph.leagues ?? [];

/** Each of these won so many Worlds the year before the career: 12 points. */
const known = (worlds: Readonly<Record<string, number>>): Career => {
	const honours: RealHonours = {
		competitions: Array.from({ length: 9 }, (_, index) => ({
			year: YEAR - 1,
			event: "worlds",
			name: `Worlds ${index}`,
			champion: { name: "Old", id: "old" },
		})),
		players: Object.entries(worlds).map(([player, times]) => ({
			player,
			titles: Array.from({ length: times }, (_, index) => index),
			lostFinals: [],
			awards: [],
			starterYears: [],
		})),
	};
	return { ...created, content: { ...created.content, honours } };
};

type Games = readonly (readonly [
	player: string,
	team: string,
	games: number,
])[];
const rowsOf = (games: Games, year = YEAR): CareerRows => ({
	honours: [],
	placings: [],
	rosters: games.map(([player, team, games]) => ({
		year,
		competition: league,
		team,
		player,
		role: "mid",
		games,
		wins: 0,
		best: 0,
	})),
	players: [],
	teams: [],
});
/** Points of each club's squad. */
const squads = (career: Career, rows: CareerRows) =>
	Object.fromEntries(
		[...squadPopularity(career, rows)].map(([team, points]) => [
			team,
			points / SCALE,
		]),
	);

const five: Games = ["a", "b", "c", "d", "e"].map((id) => [id, "forge", 10]);

describe("how well known a squad is", () => {
	it("is the mean of its five most used players", () => {
		expect(squads(known({ a: 1, b: 2 }), rowsOf(five))).toEqual({
			forge: (12 + 24) / 5,
		});
		// The sixth counts for nothing, however well known he is.
		const sixth = rowsOf([...five, ["star", "forge", 9]]);
		expect(squads(known({ a: 1, star: 3 }), sixth)).toEqual({ forge: 12 / 5 });
	});

	it("counts nobody over 40 points", () => {
		expect(squads(known({ a: 9 }), rowsOf(five))).toEqual({ forge: 40 / 5 });
	});

	it("tells apart two players over 40 points, and reads only the club asked for (#2018)", () => {
		const career = known({ a: 4, b: 5 });
		const rows = rowsOf([...five, ["x", "harbor", 10]]);
		const all = knownSquads(career, rows, YEAR);
		expect([...all.keys()].sort()).toEqual(["forge", "harbor"]);
		expect(
			all
				.get("forge")
				?.slice(0, 2)
				.map(({ id, points }) => [id, points / SCALE]),
		).toEqual([
			["a", 48],
			["b", 60],
		]);
		expect([...knownSquads(career, rows, YEAR, "harbor")]).toEqual([
			["harbor", all.get("harbor")],
		]);
	});

	it("A7: whoever moved in the middle of the year counts where he played most", () => {
		const career = known({ star: 1 });
		const moved = (before: number, after: number) =>
			squads(
				career,
				rowsOf([
					["star", "forge", before],
					["star", "harbor", after],
					["x", "forge", 30],
					["y", "harbor", 30],
				]),
			);
		expect(moved(12, 8)).toEqual({ forge: 6, harbor: 0 });
		expect(moved(8, 12)).toEqual({ forge: 0, harbor: 6 });
	});

	it("breaks a tie in games by id, whatever the order of the rows", () => {
		const inBothOrders = (career: Career, games: Games) => {
			const straight = squads(career, rowsOf(games));
			expect(squads(career, rowsOf([...games].reverse()))).toEqual(straight);
			return straight;
		};
		// The fifth and the sixth played as much.
		const six: Games = [...five, ["f", "forge", 10]];
		expect(inBothOrders(known({ e: 1 }), six)).toEqual({ forge: 12 / 5 });
		expect(inBothOrders(known({ f: 1 }), six)).toEqual({ forge: 0 });
		// Half of the year in each club.
		const split: Games = [
			["star", "forge", 10],
			["star", "harbor", 10],
			["x", "forge", 30],
			["y", "harbor", 30],
		];
		expect(inBothOrders(known({ star: 1 }), split)).toEqual({
			forge: 6,
			harbor: 0,
		});
	});

	it("D4: a club that used fewer than five counts those it used", () => {
		expect(squads(known({ a: 1 }), rowsOf(five.slice(0, 3)))).toEqual({
			forge: 4,
		});
	});

	it("only the season that closes says who was used", () => {
		expect(squads(known({ a: 1 }), rowsOf(five, YEAR - 1))).toEqual({});
	});

	it("A7: what he won this season does not count until the next one", () => {
		const { season } = created.season;
		if (!season) throw new Error("no season");
		const won: CareerRows = {
			...rowsOf(five.map(([player, team]) => [player, team, 20])),
			honours: [
				{
					year: YEAR,
					competition: league,
					team: "forge",
					position: 1,
					mvp: null,
				},
			],
		};
		expect(squads(known({}), won)).toEqual({ forge: 0 });
		// A year later: the title and the year as a starter of each, the three
		// all-pro teams of one role, and a fifth of it all.
		const next: Career = {
			...known({}),
			season: { ...created.season, season: { ...season, year: YEAR + 1 } },
		};
		const later = rowsOf(five, YEAR + 1);
		expect(
			squads(next, { ...won, rosters: [...won.rosters, ...later.rosters] }),
		).toEqual({ forge: ((5 * (3 + 1) + 3) * 1.2) / 5 });
	});
});
