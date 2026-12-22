import {
	type AiManager,
	aiManager,
	MANAGER_PROFILES,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { nickKey } from "../identity/nick";
import { careerCore } from "./career.fixtures";
import {
	generateManager,
	managerReputation,
	nextManagerIndex,
	realNickKeys,
} from "./managers";
import { reputation, reputationOf } from "./reputation";

// Plan 52, G1 to G4 (#1758): each AI club has a manager generated from the
// career's seed with the `managers` stream: nick, nationality and profile.
// The user's club has none. Its reputation is the user's function over its
// own seasons.

const career = (seed: number, team = "forge") => {
	const game = careerCore();
	game.send("career.create", { team, content: "fictional", seed });
	const state = game.session().state.career;
	if (!state) throw new Error("no career");
	return state;
};

const teamsOf = (state: ReturnType<typeof career>) => [
	...(state.season.season?.graph.teams.values() ?? []),
];

describe("the AI managers of a new career (G1)", () => {
	it("are one per AI club, none for the user's, from the career's first season", () => {
		const state = career(3);
		const teams = teamsOf(state).map(({ id }) => id);
		const managed = state.managers.map(({ team }) => team);
		expect([...managed].sort()).toEqual(
			teams.filter((team) => team !== "forge").sort(),
		);
		expect(state.managers.map(({ id }) => id)).toEqual(
			state.managers.map((_, n) => `manager-${n + 1}`),
		);
		for (const manager of state.managers) {
			expect(aiManager.parse(manager)).toEqual(manager);
			expect(manager).toMatchObject({ since: 2026, records: [] });
		}
	});

	it("leave the club the user picks without one, whichever it is", () => {
		const state = career(3, "shoal");
		expect(state.managers.some(({ team }) => team === "shoal")).toBe(false);
		expect(state.managers.some(({ team }) => team === "forge")).toBe(true);
	});

	it("come from the players' nationalities of the club's league", () => {
		const state = career(3);
		const leagueOf = new Map(
			teamsOf(state).map(({ id, competition }) => [id, competition]),
		);
		for (const { team, nationality } of state.managers) {
			const local = state.content.content.players.filter(
				(player) => leagueOf.get(player.team) === leagueOf.get(team ?? ""),
			);
			expect(local.map((player) => player.nationality)).toContain(nationality);
		}
	});
});

describe("managers from the seed (G2)", () => {
	it("are the same with the same seed, and others with another", () => {
		expect(career(3).managers).toEqual(career(3).managers);
		const identity = (managers: readonly AiManager[]) =>
			managers.map(({ nick, profile }) => `${nick}:${profile}`);
		expect(identity(career(4).managers)).not.toEqual(
			identity(career(3).managers),
		);
	});

	it("draw every profile over a few careers", () => {
		const drawn = new Set(
			[1, 2, 3, 4, 5, 6].flatMap((seed) =>
				career(seed).managers.map(({ profile }) => profile),
			),
		);
		expect([...drawn].sort()).toEqual([...MANAGER_PROFILES].sort());
	});

	it("generates one for a takeover in the middle of a season, apart from the rest", () => {
		const state = career(3);
		const season = state.season.season;
		if (!season) throw new Error("no season");
		const taken = new Set(state.managers.map(({ nick }) => nickKey(nick)));
		const takeover = {
			seed: season.seed,
			year: season.year,
			team: "shoal",
			index: nextManagerIndex(state.managers, season.year),
			teams: teamsOf(state),
			content: state.content,
			taken,
		};
		const fresh = generateManager(takeover);
		expect(fresh).toEqual(generateManager(takeover));
		expect(fresh).toMatchObject({
			id: "manager-202601",
			team: "shoal",
			since: 2026,
		});
		expect(taken.has(nickKey(fresh.nick))).toBe(false);
		expect(aiManager.parse(fresh)).toEqual(fresh);
	});
});

describe("the id of a new manager", () => {
	it("starts with the season's year and goes one past the highest", () => {
		const { managers } = career(3);
		const [first] = managers;
		if (!first) throw new Error("no manager");
		expect(nextManagerIndex(managers, 2027)).toBe(202701);
		const later = [{ ...first, id: "manager-202704" }, ...managers];
		expect(nextManagerIndex(later, 2027)).toBe(202705);
		expect(nextManagerIndex(later, 2030)).toBe(203001);
	});
});

describe("never a real nick (G3)", () => {
	it("in the fictional set: no handle, staff or coach name", () => {
		for (const seed of [1, 2, 3, 4, 5]) {
			const state = career(seed);
			const real = realNickKeys(state.content);
			expect(real.size).toBeGreaterThan(0);
			for (const { nick } of state.managers)
				expect(real.has(nickKey(nick))).toBe(false);
		}
	});

	it("reads the content's players, staff and coaches as real", () => {
		const { content } = career(3);
		const real = realNickKeys(content);
		const [player] = content.content.players;
		const [team] = content.match.teams;
		expect(real.has(nickKey(player?.handle ?? ""))).toBe(true);
		expect(real.has(nickKey(team?.coach.name ?? ""))).toBe(true);
	});
});

describe("the reputation of an AI manager (G4)", () => {
	it("without seasons is the user's for the same club, as estimated", () => {
		const state = career(3);
		const season = { teams: teamsOf(state) };
		for (const manager of state.managers) {
			const own = managerReputation(manager);
			expect(own).toEqual(reputationOf([], season, manager.team ?? ""));
			expect(own.seasons).toBe(0);
		}
	});

	it("is the user's function over its own seasons", () => {
		const [manager] = career(3).managers;
		if (!manager) throw new Error("no manager");
		const records = [
			{ season: 2026, level: 8000, placement: 2, teams: 10, titles: [] },
			{ season: 2027, level: 8000, placement: 1, teams: 10, titles: [8000] },
		];
		expect(managerReputation({ ...manager, records })).toEqual(
			reputation({ seasons: records, start: manager.start }),
		);
	});
});
