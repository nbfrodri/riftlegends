import {
	CONTRACT_VERSION,
	type ContentDatabase,
	contentDatabase,
	draftQueries,
	parseQuery,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { fictionalContent } from "../ai/fixtures/content";
import { loadRealContent } from "../content/real";
import { fictionalMatchContent } from "../match/fixtures/content";
import { openSession } from "../server/dispatcher";
import { draftDispatcher, draftStateWith } from "./index";
import { averageAttributes } from "./role-averages";
import { initialSeries, type SeriesState } from "./series";

// Parsed once, when the file loads, so no test pays for it within its
// limit (#1304).
const realContent = loadRealContent();

const real = () => {
	const { draft, match } = realContent;
	return { content: draft, match };
};

const ask = (state: SeriesState, params: object = {}) =>
	draftDispatcher.query(openSession(1, state), {
		v: CONTRACT_VERSION,
		kind: "content.database",
		sessionId: 1,
		params,
	});

const database = (state: SeriesState, params: object = {}): ContentDatabase => {
	const result = ask(state, params);
	if (!result.ok) throw new Error(JSON.stringify(result));
	return contentDatabase.parse(result.view);
};

const withReal = () =>
	draftStateWith(fictionalContent, fictionalMatchContent, { real });

describe("content.database (#443)", () => {
	it("is a query of the draft catalog that may name a content set", () => {
		for (const params of [{}, { content: "real" }])
			expect(
				parseQuery(draftQueries, {
					v: CONTRACT_VERSION,
					kind: "content.database",
					sessionId: 1,
					params,
				}).ok,
			).toBe(true);
	});

	it("lists every real player, subs included, with team, level and attributes", () => {
		const { draft } = realContent;
		const { players } = database(withReal(), { content: "real" });
		expect(players.map((p) => p.id)).toEqual(draft.players.map((p) => p.id));
		expect(players.some((p) => p.sub)).toBe(true);
		for (const player of players) {
			const source = draft.players.find((p) => p.id === player.id);
			expect(player).toMatchObject({
				team: source?.team,
				role: source?.role,
				handle: source?.handle,
				level: source?.level,
				sub: source?.sub ?? false,
			});
			expect(player.nationality).toBe(source?.nationality);
			expect(player.birthDate).toBe(source?.birthDate);
			expect(player.estimated ?? []).toEqual(source?.estimated ?? []);
			expect(Object.keys(player.attributes)).toHaveLength(25);
		}
	});

	it("gives each player's positions with their mastery, the main one first (plan 50, U1)", () => {
		const { players } = database(withReal(), { content: "real" });
		const positionsOf = (handle: string) =>
			players.find((p) => p.handle === handle)?.positions;
		expect(positionsOf("Faker")).toEqual([{ role: "mid", mastery: 100 }]);
		expect(positionsOf("Hiro02")).toEqual([
			{ role: "top", mastery: 100 },
			{ role: "mid", mastery: 75 },
			{ role: "jungle", mastery: 53 },
		]);
	});

	it("lists every real team with short name, league, region, seed and coach", () => {
		const { match } = realContent;
		const { teams } = database(withReal(), { content: "real" });
		// #865: the content has the top leagues only, each its own region.
		expect(teams).toEqual(
			match.teams.map(({ id, name, short, league, seed, coach }) => ({
				id,
				name,
				...(short && { short }),
				...(league && { league, region: league }),
				seed,
				coach,
			})),
		);
	});

	it("#865: averages each role's real attributes by league, region, world and starters", () => {
		const { match } = realContent;
		const { players, averages } = database(withReal(), { content: "real" });
		const leagueOf = new Map(match.teams.map((team) => [team.id, team.league]));
		const lckMids = players.filter(
			(p) =>
				p.role === "mid" && p.team !== null && leagueOf.get(p.team) === "LCK",
		);
		const entry = (reference: string, group?: string) =>
			averages.find(
				(a) =>
					a.role === "mid" && a.reference === reference && a.group === group,
			)?.attributes;
		expect(entry("league", "LCK")).toEqual(
			averageAttributes(lckMids.map((p) => p.attributes)),
		);
		expect(entry("region", "LCK")).toEqual(entry("league", "LCK"));
		expect(entry("world")).toEqual(
			averageAttributes(
				players.filter((p) => p.role === "mid").map((p) => p.attributes),
			),
		);
		expect(entry("starters")).toEqual(
			averageAttributes(
				players
					.filter((p) => p.role === "mid" && !p.sub)
					.map((p) => p.attributes),
			),
		);
		// Five roles, each with six leagues, six regions, world and starters.
		expect(averages).toHaveLength(5 * 14);
	});

	it("gives each player's champion pool with mastery", () => {
		const { players } = database(withReal());
		const first = players[0];
		const source = fictionalContent.players.find((p) => p.id === first?.id);
		expect(first?.pool.map((entry) => entry.champion)).toEqual(
			[
				...(source?.mains ?? []),
				...(source?.secondary ?? []),
				...(source?.weak ?? []),
			].filter((champion) => first?.pool.some((e) => e.champion === champion)),
		);
		expect(first?.pool.length).toBeGreaterThan(0);
	});

	it("is empty in a session without content and rejects an unknown set", () => {
		expect(database(initialSeries)).toEqual({
			teams: [],
			players: [],
			averages: [],
		});
		expect(
			ask(draftStateWith(fictionalContent, fictionalMatchContent), {
				content: "real",
			}),
		).toMatchObject({
			ok: false,
			error: { code: "invalid-command", params: { path: "content" } },
		});
	});
});
it("returns the staff and the level in each post", () => {
	const { staff } = database(withReal(), { content: "real" });
	expect(staff?.members.map((m) => m.id)).toEqual(
		realContent.match.staff?.map((m) => m.id),
	);
	expect(Object.keys(staff?.members[0]?.levels ?? {})).toHaveLength(5);
});
