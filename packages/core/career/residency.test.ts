import type { CareerOverview, Residency } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { stageDays } from "../competition/calendar-windows";
import { leagueFinances } from "../content/league-finances";
import { min } from "../math/int";
import { careerCore, type Fact } from "./career.fixtures";
import { careerOf, change, type MarketGame, marketOf } from "./market.fixtures";
import {
	importsIn,
	type MarketState,
	offerFrom,
	playerIn,
} from "./market-people";
import { clubOverview, playerRow } from "./market-views.fixtures";
import { foldClubMoves, residencyOf } from "./residency";
import { newResidents } from "./residency-news";
import { reopened } from "./staff-market.fixtures";

// Plan 52, S1 to S8 (#2046): who is local, resident or an import in a league,
// with the leagues and calendars of the real content.

const G2 = "G2 Esports";
const FIRST = 2026;
/** Before any league plays, and between its first two splits. */
const OFFSEASON = -20;
const SPRING = 75;

let game: MarketGame;
let created: readonly Fact[];
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = careerCore();
	created = game.send("career.create", { team: G2, content: "real", seed: 7 });
	opened = game.session();
});
beforeEach(() => game.restore(opened));

const players = () => careerOf(game).content.content.players;
const clubsOf = (league: string) =>
	[...marketOf(game).season.graph.teams.values()]
		.filter(({ competition }) => competition === league)
		.map(({ id }) => id as string);
const clubOf = (league: string, index = 0) => {
	const club = clubsOf(league)[index];
	if (!club) throw new Error(`no club ${index} in ${league}`);
	return club;
};
/** Someone from `country` who starts the career in `league`. */
const someone = (league: string, country: string) => {
	const clubs = clubsOf(league);
	const found = players().find(
		({ team, nationality }) => clubs.includes(team) && nationality === country,
	);
	if (!found) throw new Error(`nobody from ${country} in the ${league}`);
	return found;
};

/** Joins `to`, or is left without a club, on `day` of `year`. */
type Step = readonly [year: number, day: number, to: string | null];

/** The career in `year`, once `player` made `steps`. */
function after(
	player: string,
	steps: readonly Step[],
	year: number,
): MarketState {
	const { career, season, day } = marketOf(game);
	let from: string | null =
		players().find(({ id }) => id === player)?.team ?? null;
	const moves = steps.map(([movedIn, on, to], position) => {
		const move = {
			position,
			year: movedIn,
			day: on,
			person: player,
			kind: "player" as const,
			from,
			to,
			post: null,
		};
		from = to;
		return move;
	});
	return {
		career: { ...career, clubMoves: foldClubMoves(career.clubMoves, moves) },
		season: { ...season, year },
		day,
	};
}
const residency = (
	player: string,
	steps: readonly Step[],
	year: number,
	league = "LEC",
) => residencyOf(after(player, steps, year), player, league);

const local: Residency = { status: "local" };
const left = (seasonsLeft: number): Residency => ({
	status: "import",
	seasonsLeft,
});
const resident = (since: number | null): Residency => ({
	status: "resident",
	since,
});

let korean: string;
beforeEach(() => {
	korean = someone("LCK", "KR").id;
});

describe("four full seasons in a row (S1)", () => {
	it("make him a resident in the next preseason, not before", () => {
		const steps: Step[] = [[FIRST, OFFSEASON, G2]];
		expect(
			[0, 1, 2, 3, 4, 5].map((n) => residency(korean, steps, FIRST + n)),
		).toEqual([
			left(4),
			left(3),
			left(2),
			left(1),
			resident(2030),
			resident(2030),
		]);
	});

	it("go on in another club of the region, also through a free day", () => {
		const other = clubOf("LEC", clubOf("LEC") === G2 ? 1 : 0);
		const steps: Step[] = [
			[FIRST, OFFSEASON, G2],
			[2027, OFFSEASON, other],
			[2028, OFFSEASON, null],
			[2028, OFFSEASON + 7, G2],
			[2029, SPRING, other],
		];
		expect(residency(korean, steps, 2030)).toEqual(resident(2030));
	});
});

describe("the leagues of the region (S2)", () => {
	/** `league` as if its first club played in `division`, one of its seconds. */
	const playsIn = (club: string, division: string) => {
		const { career, season } = marketOf(game);
		const team = season.graph.teams.get(club);
		if (!team) throw new Error(`no ${club}`);
		const teams = new Map([
			...season.graph.teams,
			[club, { ...team, competition: division as typeof team.competition }],
		]);
		change(game, {
			season: {
				...career.season,
				season: { ...season, graph: { ...season.graph, teams } },
			},
		});
	};

	it("count a second division", () => {
		const club = clubOf("LEC", 3);
		playsIn(club, "LFL");
		const steps: Step[] = [
			[FIRST, OFFSEASON, club],
			[2028, OFFSEASON, G2],
		];
		expect(residency(korean, steps, 2030)).toEqual(resident(2030));
	});

	it("share the second divisions of Latin America, and nothing else", () => {
		const club = clubOf("LCS");
		playsIn(club, "LRS");
		const there: Step[] = [[FIRST, OFFSEASON, club]];
		for (const league of ["LCS", "CBLOL"])
			expect(residency(korean, there, 2030, league)).toEqual(resident(2030));
		expect(residency(korean, there, 2030, "LEC")).toEqual(left(4));
		const north: Step[] = [...there, [2028, OFFSEASON, clubOf("LCS", 1)]];
		expect(residency(korean, north, 2030, "LCS")).toEqual(resident(2030));
		expect(residency(korean, north, 2030, "CBLOL")).toEqual(left(4));
	});
});

describe("a season counts if it starts and ends in the region (S3)", () => {
	it("not the one he arrives in once it has started", () => {
		const steps: Step[] = [[FIRST, SPRING, G2]];
		expect(residency(korean, steps, 2027)).toEqual(left(4));
		expect(residency(korean, steps, 2030)).toEqual(left(1));
		expect(residency(korean, steps, 2031)).toEqual(resident(2031));
	});

	it("not the one a free agent signs in between splits", () => {
		const steps: Step[] = [
			[FIRST, OFFSEASON, null],
			[FIRST, SPRING, G2],
		];
		expect(residency(korean, steps, 2027)).toEqual(left(4));
		expect(residency(korean, steps, 2031)).toEqual(resident(2031));
	});

	it("not the one he spends in part in another region", () => {
		const steps: Step[] = [
			[FIRST, OFFSEASON, G2],
			[2027, SPRING, clubOf("LPL")],
			[2027, SPRING + 7, G2],
		];
		expect(residency(korean, steps, 2028)).toEqual(left(4));
		expect(residency(korean, steps, 2032)).toEqual(resident(2032));
	});

	it("starts the first day its league plays", () => {
		const league = marketOf(game).season.formats.find(({ id }) => id === "LEC");
		const start = (league?.stages ?? [])
			.map(({ window }) => stageDays(window, FIRST).startDay)
			.reduce(min);
		expect(residency(korean, [[FIRST, start - 1, G2]], 2027)).toEqual(left(3));
		expect(residency(korean, [[FIRST, start, G2]], 2027)).toEqual(left(4));
	});

	it("without a club at its end, it neither counts nor breaks the row", () => {
		const steps: Step[] = [
			[FIRST, OFFSEASON, G2],
			[2027, SPRING, null],
			[2028, OFFSEASON, G2],
		];
		expect(residency(korean, steps, 2028)).toEqual(left(3));
		expect(residency(korean, steps, 2031)).toEqual(resident(2031));
	});
});

describe("starting again (S4)", () => {
	const earned: Step[] = [[FIRST, OFFSEASON, G2]];

	it("he loses it the day he goes to another region", () => {
		const gone: Step[] = [...earned, [2030, SPRING, clubOf("LPL")]];
		expect(residency(korean, gone, 2030)).toEqual(left(4));
		const back: Step[] = [...gone, [2031, OFFSEASON, G2]];
		expect(residency(korean, back, 2031)).toEqual(left(4));
		expect(residency(korean, back, 2035)).toEqual(resident(2035));
	});

	it("also if he is back before the season starts", () => {
		const back: Step[] = [
			...earned,
			[2030, OFFSEASON, clubOf("LPL")],
			[2030, OFFSEASON + 7, G2],
		];
		expect(residency(korean, back, 2030)).toEqual(left(4));
		expect(residency(korean, back, 2031)).toEqual(left(3));
	});

	it("also in a club that is not in the career", () => {
		const gone: Step[] = [...earned, [2030, OFFSEASON, "an academy"]];
		expect(residency(korean, gone, 2030)).toEqual(left(4));
	});

	it("he keeps it as a free agent until a whole season has passed", () => {
		const free: Step[] = [...earned, [2030, OFFSEASON, null]];
		expect(residency(korean, free, 2030)).toEqual(resident(2030));
		expect(residency(korean, free, 2031)).toEqual(left(4));
		const signed: Step[] = [...free, [2030, SPRING, G2]];
		expect(residency(korean, signed, 2031)).toEqual(resident(2030));
	});
});

describe("who needs no years", () => {
	it("S5: whoever started in the region is always local there", () => {
		const { id } = someone("LEC", "KR");
		const gone: Step[] = [[FIRST, OFFSEASON, clubOf("LPL")]];
		for (const year of [FIRST, 2035])
			expect(residency(id, gone, year)).toEqual(local);
	});

	it("S6: whoever plays in the region of his nationality is local", () => {
		const { id } = someone("LCS", "KR");
		expect(residency(id, [], FIRST, "LCK")).toEqual(local);
		expect(residency(id, [], FIRST, "LPL")).toEqual(left(4));
	});

	it("S6: his country counts wherever its league gives residence", () => {
		const { id, team } = players().find(
			({ nationality }) => nationality === "AR",
		) ?? { id: "", team: "" };
		const { content } = careerOf(game);
		// As if he had started far from both leagues.
		const abroad = content.content.players.map((player) =>
			player.id === id ? { ...player, team: clubOf("LCK") } : player,
		);
		expect(team).not.toBe("");
		change(game, {
			content: { ...content, content: { ...content.content, players: abroad } },
		});
		for (const league of ["LCS", "CBLOL"])
			expect(residency(id, [], FIRST, league)).toEqual(local);
		expect(residency(id, [], FIRST, "LEC")).toEqual(left(4));
	});

	it("S6: without a nationality, only where he started counts", () => {
		const { id } = someone("LCS", "KR");
		const { content } = careerOf(game);
		const unknown = content.content.players.map((player) => {
			if (player.id !== id) return player;
			const { nationality: _, ...rest } = player;
			return rest;
		});
		change(game, {
			content: {
				...content,
				content: { ...content.content, players: unknown },
			},
		});
		expect(residency(id, [], FIRST, "LCK")).toEqual(left(4));
		expect(residency(id, [], FIRST, "LCS")).toEqual(local);
	});
});

describe("one source for everyone (S7)", () => {
	it("a new resident frees his slot in the limits, his decision and the views", () => {
		const { role, id } =
			players().find(
				({ team, sub, nationality, role: position }) =>
					clubsOf("LPL").includes(team) &&
					!sub &&
					nationality === "CN" &&
					position === "mid",
			) ?? {};
		const holder = players().find(
			(own) => own.team === G2 && own.role === role && !own.sub,
		);
		if (!id || !holder) throw new Error("nobody to swap");
		game.move({ type: "contract.released", player: holder.id, team: G2 });
		game.move({
			type: "market.transferred",
			day: OFFSEASON,
			player: id,
			from: null,
			to: G2,
			fee: 0,
		});
		const seen = (year: number) => {
			const { season } = careerOf(game);
			if (!season.season) throw new Error("no season");
			change(game, {
				season: { ...season, season: { ...season.season, year } },
			});
			const state = marketOf(game);
			const player = playerIn(state, id as never);
			if (!player) throw new Error(`no ${id}`);
			const terms = { id: "o", salary: 1, years: 1 };
			return {
				slots: importsIn(state, G2),
				offered: offerFrom(state, player, G2, terms).residency,
				header: clubOverview(game).imports.starters,
				row: playerRow(game, id)?.residency,
			};
		};
		expect(seen(2029)).toEqual({
			slots: 1,
			offered: "import",
			header: 1,
			row: left(1),
		});
		expect(seen(2030)).toEqual({
			slots: 0,
			offered: "resident",
			header: 0,
			row: resident(2030),
		});
	});
});

it("S8: a career read back counts from its own facts, and saves nothing new", () => {
	const { position } = game.session();
	const facts = [
		{
			type: "market.transferred",
			day: OFFSEASON,
			player: korean,
			from: players().find(({ id }) => id === korean)?.team,
			to: G2,
			fee: 0,
		},
		{ type: "contract.released", day: SPRING, player: korean, team: G2 },
	];
	game.move(...facts);
	const told = [
		...created,
		...facts.map((fact, i) => ({ ...fact, position: position + i })),
	];
	const { career } = reopened({ ...game, told });
	expect(career?.clubMoves).toEqual(careerOf(game).clubMoves);
	expect(career?.clubMoves.get(korean)).toEqual([
		{ year: FIRST, day: OFFSEASON, to: G2 },
		{ year: FIRST, day: SPRING, to: null },
	]);
});

describe("whatever the moves", () => {
	const anyCareer = () => {
		const clubs = [
			G2,
			clubOf("LEC", 1),
			clubOf("LPL"),
			clubOf("LCK"),
			null,
		] as const;
		return fc
			.array(
				fc.tuple(
					fc.integer({ min: FIRST, max: 2036 }),
					fc.constantFrom(OFFSEASON, SPRING),
					fc.constantFrom(...clubs),
				),
				{ maxLength: 12 },
			)
			.map((steps) => steps.sort((a, b) => a[0] - b[0] || a[1] - b[1]));
	};
	const inEurope = (club: string | null) =>
		clubsOf("LEC").some((id) => id === club);

	it("a resident has not been abroad in the four seasons before", async () => {
		await fc.assert(
			fc.property(anyCareer(), (steps) => {
				const now = residency(korean, steps, 2037);
				if (now.status !== "resident" || now.since === null) return;
				const arrival = now.since - 4;
				expect(arrival).toBeGreaterThanOrEqual(FIRST);
				for (const [year, , to] of steps)
					if (year > arrival) expect(to === null || inEurope(to)).toBe(true);
			}),
		);
	});

	it("each year brings him at most one season closer", async () => {
		await fc.assert(
			fc.property(
				anyCareer(),
				fc.integer({ min: FIRST, max: 2036 }),
				(steps, year) => {
					const until = (last: number) => {
						const known = steps.filter(([movedIn]) => movedIn <= last);
						const now = residency(korean, known, last);
						return now.status === "import" ? now.seasonsLeft : 0;
					};
					expect(until(year + 1)).toBeGreaterThanOrEqual(until(year) - 1);
				},
			),
		);
	});

	it("only an import takes a slot, and never where he started", async () => {
		expect(leagueFinances("LCK").residentFrom).toContain("LCK");
		await fc.assert(
			fc.property(anyCareer(), (steps) => {
				expect(residency(korean, steps, 2037, "LCK")).toEqual(local);
			}),
		);
	});
});

describe("what the screens say (#2047)", () => {
	/** A starter of the user's who came from Korea as the career started. */
	let imported: ReturnType<typeof players>[number];
	beforeEach(() => {
		const own = players().find(({ team, sub }) => team === G2 && !sub);
		if (!own) throw new Error("nobody starts");
		imported = own;
		const { content } = careerOf(game);
		change(game, {
			content: {
				...content,
				content: {
					...content.content,
					players: content.content.players.map((player) =>
						player.id === own.id
							? { ...player, team: clubOf("LCK"), nationality: "KR" }
							: player,
					),
				},
			},
		});
	});
	/** The career in `year`, once G2 has played `series`. */
	function reach(year: number, series: readonly object[] = []) {
		const { career } = after(imported.id, [[FIRST, OFFSEASON, G2]], year);
		const { season } = career.season;
		if (!season) throw new Error("no season");
		const records = new Map(series.map((record, i) => [`${i}`, record]));
		change(game, {
			clubMoves: career.clubMoves,
			season: {
				...career.season,
				season: { ...season, year, records: records as never },
			},
		});
	}
	const he = () => ({ player: imported.id, handle: imported.handle });

	it.each([
		[2028, 2],
		[2029, 1],
	])("in %i the market says that he lacks %i", (year, seasonsLeft) => {
		reach(year);
		const { imports, importPlayers } = clubOverview(game);
		expect(importPlayers).toContainEqual({ ...he(), seasonsLeft });
		expect(importPlayers).toHaveLength(imports.starters);
	});

	it("a resident is no longer among them", () => {
		reach(2030);
		const { imports, importPlayers } = clubOverview(game);
		expect(importPlayers.map(({ player }) => player)).not.toContain(
			imported.id,
		);
		expect(importPlayers).toHaveLength(imports.starters);
	});

	const told = () =>
		(game.query("career.overview", {}) as CareerOverview).residents;
	it.each([
		[2029, undefined],
		[2030, "told"],
		[2031, undefined],
	])("the home in %i: %s", (year, expected) => {
		reach(year);
		expect(told()).toEqual(expected && [he()]);
	});

	it("the new residents of another club are not told", () => {
		reach(2030);
		change(game, { team: clubOf("LEC", 1) });
		expect(residencyOf(marketOf(game), imported.id, "LEC")).toEqual(
			resident(2030),
		);
		expect(newResidents(marketOf(game))).toEqual([]);
	});

	it("a sacked user has none", () => {
		reach(2030);
		change(game, { sacked: { season: 2030, reason: "grave" } });
		expect(told()).toBeUndefined();
	});

	it("the home tells it until the user plays a series", () => {
		const series = (team: string) => ({ day: 10, teams: [team, "other"] });
		reach(2030, [series(clubOf("LEC", 1))]);
		expect(newResidents(marketOf(game))).toEqual([he()]);
		reach(2030, [series(G2)]);
		expect(newResidents(marketOf(game))).toEqual([]);
	});
});
