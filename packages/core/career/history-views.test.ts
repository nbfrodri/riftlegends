import { expect, it } from "vitest";
import type { Emitted } from "../server/dispatcher";
import { careerCore } from "./career.fixtures";
import { careerTeamHistory } from "./history-club";
import { careerNames, coachesOf } from "./history-people";
import { careerPlayerCareer } from "./history-player";
import { careerTitles } from "./history-titles";
import { careerHistory } from "./history-year";
import { projectFacts } from "./projections";
import { withRosterMoves } from "./rosters";

// The history of a year with three splits (plan 27, H1 to H3; #1722): a real
// career whose LCK was played by hand, as its Road to MSI gives no title.

const T1 = [
	"Doran~73b6bb25f732b978",
	"Oner",
	"Faker",
	"Peyz",
	"Keria",
] as const;
const GEN = ["Kiin", "Canyon", "Chovy", "Ruler", "Duro"] as const;
type Five = readonly string[];
type Side = readonly [team: string, five: Five];

const lines = ([team, five]: Side, best?: string) =>
	five.map((player) => ({
		player,
		team,
		champion: "Ahri",
		rating: player === best ? 95 : 60,
		participation: 5000,
		kills: 2,
		deaths: 1,
		assists: 3,
		gold: 9000,
		damage: 12000,
		vision: 20,
	}));

/** A stage of one series, two games to one, that `winner` takes. */
function stage(
	id: string,
	{ winner, loser, best }: { winner: Side; loser: Side; best: string },
): Emitted[] {
	const game = (won: Side) => ({
		type: "match.ended",
		winner: won[0],
		duration: 1500,
		players: [
			...lines(winner, won === winner ? best : undefined),
			...lines(loser),
		],
	});
	return [
		game(winner),
		game(loser),
		game(winner),
		{
			type: "competition.seriesRecorded",
			competition: "LCK",
			stage: id,
			teams: [loser[0], winner[0]],
			score: [1, 2],
			winner: winner[0],
			day: 10,
		},
		{
			type: "competition.stageFinished",
			competition: "LCK",
			stage: id,
			standings: [winner[0], loser[0], "KT Rolster"].map((team, i) => ({
				team,
				rank: i + 1,
				seriesWins: 1,
				seriesLosses: 0,
			})),
		},
	];
}

const newT1: Five = [
	"Doran~73b6bb25f732b978",
	"Oner",
	"Nobody~1",
	"Peyz",
	"Keria",
];
const newGen: Five = ["Kiin", "Canyon", "Faker", "Ruler", "Duro"];

/** T1 wins the cup; Faker goes to Gen.G, which wins the rest with him. */
function played() {
	const core = careerCore();
	const created = core.send("career.create", {
		team: "T1",
		content: "real",
		seed: 1,
	});
	const { career } = core.session().state;
	if (!career) throw new Error("no career");
	const facts: Emitted[] = [
		...created,
		...stage("cup-playoffs", {
			winner: ["T1", T1],
			loser: ["Gen.G", GEN],
			best: "Faker",
		}),
		...stage("road-to-msi", {
			winner: ["Gen.G", GEN],
			loser: ["T1", T1],
			best: "Ruler",
		}),
		{ type: "market.transferred", player: "Faker", from: "T1", to: "Gen.G" },
		{
			type: "staff.assigned",
			team: "T1",
			post: { role: "headCoach" },
			person: "Mata",
			before: {},
			after: { headCoach: "Mata" },
		},
		...stage("season-playoffs", {
			winner: ["Gen.G", newGen],
			loser: ["T1", newT1],
			best: "Ruler",
		}),
	];
	const { rows } = projectFacts(
		null,
		facts.map((fact, position) => ({ ...fact, position })),
	);
	return { career, rows };
}
const { career, rows } = played();
const past = careerHistory(career, 2026, { rows, finalOf: () => undefined });

it("H1: a split that gives no title still tells its places and its MVP", () => {
	expect(
		past?.splits.map(({ split, champion, runnerUp, score }) => [
			split,
			champion?.club,
			runnerUp?.club,
			score,
		]),
	).toEqual([
		["winter", "T1", "Gen.G", [2, 1]],
		["spring", undefined, undefined, null],
		["summer", "Gen.G", "T1", [2, 1]],
	]);
	const [, road] = past?.splits ?? [];
	expect(road).toMatchObject({
		lineup: [],
		coach: null,
		mvp: { id: "Ruler", best: 2, games: 3, place: { from: 1, to: 1 } },
	});
	expect(road?.places).toEqual([
		{ team: "Gen.G", from: 1, to: 1 },
		{ team: "T1", from: 2, to: 2 },
		{ team: "KT Rolster", from: 3, to: 3 },
	]);
	expect(careerTitles(career, rows.titles)?.titles.slice(-2)).toMatchObject([
		{ split: "winter", champion: { club: "T1" } },
		{ split: "summer", champion: { club: "Gen.G" } },
	]);
});

it("H1: names the squad and the coach of the day of each final (P7)", () => {
	const [cup, , season] = past?.splits ?? [];
	expect(cup?.lineup.map(({ handle }) => handle)).toEqual([
		"Doran",
		"Oner",
		"Faker",
		"Peyz",
		"Keria",
	]);
	expect(cup?.lineup[2]).toMatchObject({ role: "mid", games: 3, best: 2 });
	expect(cup?.substitutes.map(({ id }) => id)).toEqual(["Painter"]);
	expect(cup?.coach?.handle).toBe("Tom");
	expect(cup?.mvp?.id).toBe("Faker");
	// Chovy lost his place, but he is still in the squad; Faker is not in T1's.
	expect(season?.lineup[2]?.id).toBe("Faker");
	expect(season?.substitutes.map(({ id }) => id)).toContain("Chovy");
	expect(season?.finalMvp).toMatchObject({ id: "Ruler", handle: "Ruler" });
});

it("H1: takes the lineup from the final, and the rest of the winners apart (D1)", () => {
	const finalOf = () => ({
		series: "the-final",
		games: [[...lines(["Gen.G", newGen]), ...lines(["T1", T1])]],
	});
	const own = [
		...rows.rosters,
		{
			...{ year: 2026, competition: "LCK", split: "summer", team: "Gen.G" },
			...{ player: "Chovy", role: "mid", games: 5, wins: 5, best: 1 },
			...{ rating: 400, kills: 1, deaths: 1, assists: 1 },
		},
	];
	const told = careerHistory(career, 2026, {
		rows: { ...rows, rosters: own },
		finalOf,
	})?.splits.at(-1);
	expect(told?.final).toMatchObject({ series: "the-final", day: 10 });
	expect(told?.lineup.map(({ id }) => id)).toEqual(newGen);
	expect(told?.others).toEqual([
		{ id: "Chovy", handle: "Chovy", role: "mid", games: 5, best: 1 },
	]);
	expect(told?.substitutes.map(({ id }) => id)).not.toContain("Chovy");
});

it("H2: a player wins with each club he played for, split by split", () => {
	const faker = careerPlayerCareer(career, "Faker", rows);
	const own = faker?.years.at(-1);
	expect(own?.clubs.map(({ club }) => club)).toEqual(["T1", "Gen.G"]);
	expect(own?.titles.map(({ split, club }) => [split, club])).toEqual([
		["winter", "T1"],
		["summer", "Gen.G"],
	]);
	expect(own?.lostFinals).toEqual([]);
	expect(faker?.firstSeason).toBe(2026);
	expect(own?.awards).toContainEqual(
		expect.objectContaining({
			tournament: "LCK",
			split: "winter",
			award: "leagueMvp",
		}),
	);
	expect(own).toMatchObject({ games: 9, rating: 677 });
	expect(own?.mates.map(({ id }) => id)).toEqual([
		"Doran~73b6bb25f732b978",
		"Oner",
		"Peyz",
		"Keria",
	]);
	// Real titles with SKT, by the club's name of that time.
	expect(
		faker?.years.find(({ year }) => year === 2013)?.titles[0],
	).toMatchObject({ club: "T1", team: "SK Telecom T1 2" });
	expect(faker?.spans.map(({ club }) => club)).toEqual(["T1", "Gen.G"]);

	const newcomer = careerPlayerCareer(career, "Nobody~1", rows);
	expect(newcomer?.player).toEqual({ id: "Nobody~1", handle: "Nobody" });
	expect(newcomer?.years).toHaveLength(1);
	expect(newcomer?.years[0]?.lostFinals).toHaveLength(1);
	// He joined T1 after its cup, so that title is not his (D1).
	expect(newcomer?.years[0]?.titles).toEqual([]);
});

it("H2: whoever changed club shows the new one before playing for it", () => {
	const moved = withRosterMoves(career, [
		{
			...{ position: 900, year: 2026, day: 0, person: "Keria" },
			...({ kind: "player", from: "T1", to: "Gen.G", post: null } as const),
		},
	]);
	const keria = careerPlayerCareer(moved, "Keria", rows);
	const { clubs, games, titles } = keria?.years.at(-1) ?? {};
	expect(clubs?.map(({ club }) => club)).toEqual(["T1", "Gen.G"]);
	expect(games).toBe(9);
	expect(titles?.map(({ club }) => club)).toEqual(["T1"]);
	expect(keria?.spans.at(-1)).toMatchObject({ club: "Gen.G", from: 2026 });
});

it("leaves out what is real of the career's first year", () => {
	const { honours } = career.content;
	if (!honours) throw new Error("no honours");
	const { competitions, players } = honours;
	const title = competitions.find(({ champion }) => champion?.id === "T1");
	if (!title) throw new Error("no title of T1");
	const content = {
		...career.content,
		honours: {
			...honours,
			competitions: [...competitions, { ...title, year: 2026 }],
			players: players.map((row) =>
				row.player === "Faker"
					? { ...row, titles: [...row.titles, competitions.length] }
					: row,
			),
		},
	};
	const own = { ...career, content };
	expect(careerTitles(own, rows.titles)).toEqual(
		careerTitles(career, rows.titles),
	);
	expect(careerPlayerCareer(own, "Faker", rows)).toEqual(
		careerPlayerCareer(career, "Faker", rows),
	);
	expect(careerTeamHistory(own, "T1", rows)).toEqual(
		careerTeamHistory(career, "T1", rows),
	);
});

it("H3: whoever coached a club at a moment is not who came with it", () => {
	const move = rows.moves.find(({ coach }) => coach === "Mata");
	if (!move) throw new Error("no move");
	const at = coachesOf(career, careerNames(career), "T1", rows.moves);
	expect(at(move.position)?.handle).toBe("Tom");
	expect(at(move.position + 1)?.handle).toBe("Mata");
});

it("H2: tells the year a player retired in, unless he came back", () => {
	const move = {
		...{ position: 900, year: 2028, day: 0, person: "Faker" },
		...({ kind: "player", from: null, to: null, post: null } as const),
	};
	const retired = [...rows.moves, move];
	expect(
		careerPlayerCareer(career, "Faker", { ...rows, moves: retired })?.retired,
	).toBe(2028);
	const back = [...retired, { ...move, position: 901, to: "T1" }];
	expect(
		careerPlayerCareer(career, "Faker", { ...rows, moves: back })?.retired,
	).toBeNull();
});

it("H3: tells a club's place over the year and each coach it finished with", () => {
	const club = careerTeamHistory(career, "T1", rows);
	const year = club?.years.at(-1);
	expect(year).toMatchObject({
		year: 2026,
		place: { from: 2, to: 2 },
		coach: { id: "Mata", handle: "Mata" },
	});
	expect(year?.titles.map(({ split }) => split)).toEqual(["winter"]);
	expect(year?.lostFinals.map(({ split }) => split)).toEqual(["summer"]);
	// Of a real year, who played most in each role for a finalist.
	const before = club?.years.find((row) => row.year === 2025);
	expect(before?.real).toBe(true);
	expect(before?.five.map(({ id, role }) => [id, role])).toEqual([
		["Doran~73b6bb25f732b978", "top"],
		["Oner", "jungle"],
		["Faker", "mid"],
		["Gumayusi", "bot"],
		["Keria", "support"],
	]);
	expect(before?.five.find(({ id }) => id === "Chovy")).toBeUndefined();
	// Worlds weighs most, so a year that won it leads.
	const [best] = club?.best ?? [];
	expect(
		club?.years
			.find((row) => row.year === best)
			?.titles.some(({ event }) => event === "worlds"),
	).toBe(true);
	expect(careerTeamHistory(career, "Nobody", rows)?.years).toEqual([]);
});

const realYear = (year: number, of = career) =>
	careerHistory(of, year, { rows, finalOf: () => undefined })?.splits;
const inRoles = (players: readonly { handle: string; role: unknown }[] = []) =>
	players.map(({ handle, role }) => `${role} ${handle}`);

it("R5: names the five of a real title and who else played it, with their role of then", () => {
	const worlds = realYear(2012)?.find(({ event }) => event === "worlds");
	expect(worlds).toMatchObject({
		champion: { team: "Taipei Assassins" },
		runnerUp: { team: "Azubu Frost" },
	});
	expect(inRoles(worlds?.lineup)).toEqual([
		"top Stanley",
		"jungle Lilballz",
		"mid Toyz",
		"bot bebe",
		"support MiSTakE",
	]);
	const lpl = realYear(2018)?.find(
		({ competition }) => competition === "LPL 2018 Spring",
	);
	expect(inRoles(lpl?.lineup)).toEqual([
		"top Letme",
		"jungle Mlxg",
		"mid Xiaohu",
		"bot Uzi",
		"support Ming",
	]);
	expect(lpl?.others).toContainEqual(
		expect.objectContaining({ handle: "Karsa", role: "jungle", games: 29 }),
	);
	const known = realYear(2024)?.find(({ event }) => event === "worlds");
	expect(known?.finalMvp).toEqual({ id: "Faker", handle: "Faker", line: null });
});

it("R5: who is on the staff today won with the role he played in", () => {
	const staff = new Set(career.content.match.staff?.map(({ id }) => id));
	const mata = realYear(2014)
		?.find(({ event }) => event === "worlds")
		?.lineup.find(({ handle }) => handle === "Mata");
	expect(staff).toContain(mata?.id);
	expect(mata?.role).toBe("support");
});

it("R5: a career saved before has it too, and what its players won stays the same", () => {
	const { honours, ...content } = career.content;
	expect(honours).toBeDefined();
	const saved = { ...career, content };
	expect(realYear(2012, saved)).toEqual(realYear(2012));
	expect(careerTitles(saved, rows.titles)).toEqual(
		careerTitles(career, rows.titles),
	);
	expect(
		careerPlayerCareer(saved, "Faker", rows)?.years.flatMap(({ titles }) =>
			titles.filter(({ year }) => year < 2026),
		),
	).toEqual([]);
});

it("R1: what was won for real in the career's first year is for the career to play", () => {
	const real = careerTitles(career, []);
	expect(real?.titles.at(-1)?.year).toBe(2025);
	expect(real?.firstSeason).toBe(2026);
});
