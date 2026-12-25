import { DatabaseSync } from "node:sqlite";
import {
	type CareerPlayerHonours,
	marketAppraisal,
	type RealHonours,
} from "@rift-legends/contracts";
import { CONTENT_VERSION, packagedDraftContent } from "@rift-legends/core";
import { describe, expect, it, vi } from "vitest";
import { shortLeague } from "../../../../packages/core/career/career.fixtures";
import {
	careerFolder,
	careerId,
	client,
	forge,
	player,
} from "./career.fixtures";

// Plan 27, R1 to R3 (#1721): what a player won, before the career from its
// content copy and in it from the projections.

const { host } = careerFolder();

const honours: RealHonours = {
	competitions: [
		{
			year: 2025,
			event: "msi",
			name: "MSI 2025",
			champion: { name: "Old Forge", id: "forge" },
		},
		// Of the career's first season, which is played: left out (D4).
		{
			year: 2026,
			event: "msi",
			name: "MSI 2026",
			champion: { name: "Forge", id: "forge" },
		},
	],
	players: [
		{
			player: "forge-mid",
			titles: [0, 1],
			lostFinals: [],
			awards: [],
			starterYears: [2025, 2026],
		},
	],
};
const withHonours = () => ({
	content: packagedDraftContent,
	match: shortLeague(4),
	version: CONTENT_VERSION,
	honours,
});

const past = (game: ReturnType<typeof client>, id: string) =>
	game.query("career.playerHonours", {
		player: id,
	}) as unknown as CareerPlayerHonours;

describe("career.playerHonours", () => {
	it("R1: gives the real ones of the career's copy, also after reopening", () => {
		const game = client(host({ fictional: withHonours }));
		const id = careerId(game.send("career.create", forge));
		const real = {
			titles: [
				{
					year: 2025,
					event: "msi",
					tournament: "msi",
					competition: "MSI 2025",
					team: "Old Forge",
					club: "forge",
				},
			],
			lostFinals: [],
			awards: [],
			starterYears: [2025],
		};
		expect(past(game, "forge-mid").real).toEqual(real);
		expect(past(game, "nobody").real?.titles).toEqual([]);
		// An MSI and a year as a starter; the level counts from 75 (plan 16, U2).
		const { popularity } = past(game, "forge-mid");
		const level = packagedDraftContent.players.find(
			({ id }) => id === "forge-mid",
		)?.level as number;
		const ofLevel = Math.max(0, level - 75) * 5_000;
		expect(popularity).toEqual({
			points: 60_000 + ofLevel,
			level: "popular",
			parts: {
				honours: 50_000,
				awards: 0,
				starterYears: 10_000,
				peakLevel: ofLevel,
			},
			starterYears: 1,
			peakLevel: level,
		});
		expect(past(game, "nobody").popularity).toMatchObject({
			points: 0,
			level: "unknown",
		});
		// Today's, apart: the same, as he won it last year, and a fifth of it (#2016).
		const { today } = past(game, "forge-mid");
		expect(today).toEqual({
			points: 72_000 + ofLevel,
			level: "popular",
			parts: { recent: 60_000, legacy: 12_000, level: ofLevel },
		});
		// How it got there: last year he had won nothing yet (#2019).
		const { course } = past(game, "forge-mid");
		expect(
			course.years.map(({ year, points, cup, estimated }) => [
				year,
				points,
				cup,
				estimated,
			]),
		).toEqual([
			[2025, 0, "msi", true],
			[2026, today.points, null, false],
		]);
		expect(course.direction).toBe("up");
		expect(past(game, "nobody").today).toMatchObject({
			points: 0,
			level: "unknown",
		});
		// The copy answers: this host has no packaged content to load.
		const again = client(host({ packaged: false }));
		again.send("career.load", { id });
		expect(past(again, "forge-mid").real).toEqual(real);
	});

	it("R3: a career without them has none, and tells its own titles", () => {
		const game = client(host({ league: 4 }));
		const id = careerId(game.send("career.create", forge));
		const raisedBy = (from: typeof game, player: string) =>
			marketAppraisal
				.parse(from.query("market.appraisal", { player }))
				.reasons.map(({ part }) => part);
		expect(raisedBy(game, "forge-mid")).not.toContain("titles");
		const play = player(forge.team);
		const champions = new Map<string, string>();
		const lines: { team: string; player: string }[] = [];
		for (let facts = play.step(game); facts; facts = play.step(game))
			for (const fact of facts) {
				if (fact.type === "match.ended")
					lines.push(...(fact.players as typeof lines));
				const [first] = (fact.standings ?? []) as { team: string }[];
				if (fact.type === "competition.stageFinished" && first)
					champions.set(String(fact.competition), first.team);
			}
		const [[competition, team] = ["", ""]] = champions;
		const winner = lines.find((line) => line.team === team)?.player ?? "";
		const { real, career } = past(game, winner);
		expect(real).toBeNull();
		expect(career.titles).toContainEqual(
			expect.objectContaining({ competition, team, club: team }),
		);
		// It raises his value at once, and also after reopening (#2020).
		const again = client(host({ packaged: false }));
		const valued = game.query("market.players", {});
		expect(raisedBy(game, winner)).toContain("titles");
		again.send("career.load", { id });
		expect(raisedBy(again, winner)).toContain("titles");
		expect(again.query("market.players", {})).toEqual(valued);
	});

	it("moves the fans of his club, with one read of the career for every squad (plan 30, D4)", () => {
		const closed = (fictional?: typeof withHonours) => {
			const game = client(host(fictional ? { fictional } : { league: 4 }));
			const id = careerId(game.send("career.create", forge));
			const play = player(forge.team, 1, 50);
			while (play.step(game));
			return { game, id };
		};
		const squads = (game: ReturnType<typeof client>) => {
			const set = game
				.send("career.nextSeason", {})
				.find(({ type }) => type === "finance.budgetSet");
			const clubs = set?.clubs as {
				team: string;
				fans: { parts: { squad: number } };
			}[];
			return Object.fromEntries(
				clubs.map(({ team, fans }) => [team, fans.parts.squad]),
			);
		};
		const { id } = closed(withHonours);
		// The career is read from its file: another host closes the season.
		const again = client(host({ packaged: false }));
		again.send("career.load", { id });
		const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
		const { [forge.team]: own = 0, ...others } = squads(again);
		const reads = prepare.mock.calls
			.map(([sql]) => /^SELECT[^;]*projections_(\w+)/.exec(sql)?.[1])
			.filter((table) => table && table !== "meta");
		prepare.mockRestore();
		expect(reads.sort()).toEqual([
			"honours",
			"placings",
			"players",
			"rosters",
			"teams",
		]);
		expect(own).toBeGreaterThan(0);
		for (const squad of Object.values(others)) expect(squad).toBeLessThan(0);
		// Where nobody was known, no squad moves anything.
		expect(Object.values(squads(closed().game)).filter(Boolean)).toEqual([]);
	});

	it("answers save-failed if the disk fails that read, and the next attempt goes on (G2)", () => {
		const game = client(host({ league: 4 }));
		game.send("career.create", forge);
		const play = player(forge.team, 1, 50);
		while (play.step(game));
		const prepare = DatabaseSync.prototype.prepare;
		const spy = vi
			.spyOn(DatabaseSync.prototype, "prepare")
			.mockImplementation(function (this: DatabaseSync, sql: string) {
				if (!/FROM projections_rosters/.test(sql))
					return prepare.call(this, sql);
				throw Object.assign(new Error("disk I/O error"), {
					code: "ERR_SQLITE_ERROR",
					errcode: 10,
				});
			});
		try {
			expect(game.attempt("career.nextSeason", {})).toEqual({
				ok: false,
				error: { code: "save-failed", params: { reason: "disk-error" } },
			});
		} finally {
			spy.mockRestore();
		}
		expect(game.attempt("career.nextSeason", {}).ok).toBe(true);
	});

	it("is null before the career exists", () => {
		const game = client(host());
		expect(past(game, "forge-mid")).toBeNull();
	});
});
