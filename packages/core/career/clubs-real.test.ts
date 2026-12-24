import {
	careerFinances,
	careerViews,
	type StaffPositions,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { careerCore } from "./career.fixtures";
import { openingRanking } from "./ranking-projection";

// Plan 28 §6 (#2007): what «Nueva carrera» shows of a club is what the career
// created with it has, whatever its seed. Each club creates its own career.

const { leagues } = careerViews.teams.parse(
	careerCore().query("career.teams", { content: "real" }),
);
type Club = (typeof leagues)[number]["teams"][number];

/** What the screen shows of `team`, read from its own career. */
function careerClub(team: string, seed: number) {
	const game = careerCore();
	const facts = game.send("career.create", { team, content: "real", seed });
	const board = facts.find(({ type }) => type === "career.objectivesSet");
	const money = careerFinances.parse(game.query("career.finances", {}));
	const database = game.query("content.database", {}) as {
		players: { id: string; team: string; level: number }[];
		staff: {
			members: { id: string; levels: Record<string, number> }[];
			positions: Record<string, StaffPositions>;
		};
	};
	const season = game.season()?.season;
	if (!season) throw new Error("no season");
	const ranking = openingRanking(
		[...season.graph.teams.values()],
		season.content.match.teams,
	);
	const {
		headCoach,
		assistantCoach,
		analysts = [],
		positionalCoaches = {},
		psychologist,
	} = database.staff.positions[team] ?? {};
	const levelAs = (role: string) => (id: string) => [
		role,
		id,
		database.staff.members.find((member) => member.id === id)?.levels[role],
	];
	const post = (role: string, id: string | undefined) =>
		id === undefined ? [] : [levelAs(role)(id)];
	return {
		objectives: board?.objectives,
		leagueRank: board?.leagueRank,
		worldPlace: ranking.find((row) => row.team === team)?.place,
		money: {
			transfers: money.left.transfers,
			wages: money.wages,
			wageLimit: money.wageLimit,
			estimated: {
				wages: money.contracts.some(({ estimated }) =>
					estimated.includes("salary"),
				),
				cap:
					money.wageLimit.by === "league" &&
					money.leagueCap?.estimated === true,
			},
		},
		players: database.players
			.filter((player) => player.team === team)
			.map(({ id, level }) => [id, level])
			.sort(),
		staff: [
			...post("headCoach", headCoach),
			...post("assistantCoach", assistantCoach),
			...analysts.map(levelAs("analyst")),
			...Object.values(positionalCoaches).map(levelAs("positionalCoach")),
			...post("psychologist", psychologist),
		],
	};
}

const shown = (club: Club) => ({
	objectives: club.objectives,
	leagueRank: club.leagueRank,
	worldPlace: club.worldPlace,
	money: club.money,
	players: [...club.starters, ...club.substitutes]
		.map(({ id, level }) => [id, level])
		.sort(),
	staff: club.staff.map(({ post, id, level }) => [post.role, id, level]),
});

describe("the clubs of «Nueva carrera» with the real content (#2007)", () => {
	const compared = leagues.flatMap(({ teams }) =>
		[teams[0], teams[teams.length >> 1], teams.at(-1)].flatMap((club) =>
			club ? [[club.id, club] as const] : [],
		),
	);

	it.each(compared)(
		"shows of %s what its own career has, with any seed",
		(id, club) => {
			for (const seed of [club.leagueRank, 4_000_000_000 - club.worldPlace])
				expect(careerClub(id, seed)).toEqual(shown(club));
		},
	);

	it("fields five starters in role order, and everyone else as substitutes", () => {
		for (const { teams } of leagues)
			for (const { id, starters, substitutes } of teams) {
				expect(
					starters.map(({ role }) => role),
					id,
				).toEqual(["top", "jungle", "mid", "bot", "support"]);
				const people = [...starters, ...substitutes].map((one) => one.id);
				expect(new Set(people).size, id).toBe(people.length);
			}
	});

	it("gives each club of the world its own place", () => {
		const places = leagues
			.flatMap(({ teams }) => teams.map(({ worldPlace }) => worldPlace))
			.sort((a, b) => a - b);
		expect(places[0]).toBe(1);
		expect(places.at(-1)).toBeLessThanOrEqual(places.length);
	});
});
