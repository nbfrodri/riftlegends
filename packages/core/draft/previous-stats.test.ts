import {
	CONTRACT_VERSION,
	draftQueries,
	type PreviousSeason,
	parseQuery,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { fictionalContent } from "../ai/fixtures/content";
import { fictionalMatchContent } from "../match/fixtures/content";
import { openSession } from "../server/dispatcher";
import { draftDispatcher, draftStateWith } from "./index";

// Plan 42, H4: outside a career, the stats queries only have the previous
// season, from the packaged real content.

const line = (player: string, games: number) => {
	const sums = {
		games,
		wins: 0,
		seconds: games * 1_800,
		kills: games,
		deaths: games,
		assists: games,
		gold: games * 12_000,
		damage: games * 20_000,
		vision: games * 40,
		teamKills: games * 15,
		teamDeaths: games * 12,
		teamGold: games * 55_000,
		teamDamage: games * 80_000,
		csGames: 0,
		csSeconds: 0,
		cs: 0,
		detailedGames: 0,
		detailedSeconds: 0,
		damageTaken: 0,
		teamDamageTaken: 0,
		soloKills: 0,
		firstBloodKills: 0,
		firstBloodAssists: 0,
		wardGames: 0,
		wardSeconds: 0,
		wardsPlaced: 0,
		wardsCleared: 0,
		controlWards: 0,
		games10: 0,
		goldDiff10: 0,
		csDiff10: 0,
		xpDiff10: 0,
		games15: 0,
		goldDiff15: 0,
		csDiff15: 0,
		xpDiff15: 0,
	};
	return { league: "LCK", player, role: "mid" as const, ...sums };
};

const previousSeason: PreviousSeason = {
	year: 2026,
	players: [line("faker", 30), line("rookie", 2)],
	teams: [],
};

const withReal = (previous?: PreviousSeason) =>
	draftStateWith(fictionalContent, fictionalMatchContent, {
		real: () => ({
			content: fictionalContent,
			match: fictionalMatchContent,
			...(previous && { previousSeason: previous }),
		}),
	});

const ask = (
	state: ReturnType<typeof withReal>,
	kind: "content.previousStats" | "content.previousLeaders",
	params: object,
) => {
	const parsed = parseQuery(draftQueries, {
		v: CONTRACT_VERSION,
		kind,
		sessionId: 1,
		params,
	});
	if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
	return draftDispatcher.query(openSession(1, state), parsed.query);
};

describe("previous season outside a career (plan 42, H4)", () => {
	it("content.previousStats gives the lines of the players asked", () => {
		const answer = ask(withReal(previousSeason), "content.previousStats", {
			players: ["faker", "nobody"],
		});
		expect(answer).toMatchObject({
			ok: true,
			view: { year: 2026, lines: [{ player: "faker", games: 30 }] },
		});
	});

	it("content.previousLeaders gives the players with the minimum", () => {
		const answer = ask(withReal(previousSeason), "content.previousLeaders", {
			league: "LCK",
			role: "mid",
			view: "players",
		});
		expect(answer).toMatchObject({
			ok: true,
			view: { year: 2026, view: "players", lines: [{ player: "faker" }] },
		});
		if (!answer.ok || !("view" in answer)) throw new Error("no view");
		expect(answer.view).toHaveProperty("lines.length", 1);
	});

	it("has no data without the real content's previous season", () => {
		expect(
			ask(withReal(), "content.previousStats", { players: ["faker"] }),
		).toEqual({ ok: true, view: { year: null, lines: [] } });
		expect(
			ask(
				draftStateWith(fictionalContent, fictionalMatchContent),
				"content.previousLeaders",
				{ league: "LCK", view: "teams" },
			),
		).toEqual({ ok: true, view: { year: null, view: "teams", lines: [] } });
	});

	it("rejects a season, an empty list of players or a role for teams", () => {
		const parse = (kind: string, params: object) =>
			parseQuery(draftQueries, {
				v: CONTRACT_VERSION,
				kind,
				sessionId: 1,
				params,
			}).ok;
		expect(parse("content.previousStats", { players: [] })).toBe(false);
		expect(
			parse("content.previousStats", { players: ["faker"], season: 2027 }),
		).toBe(false);
		expect(parse("content.previousLeaders", { view: "players" })).toBe(false);
		expect(
			parse("content.previousLeaders", {
				league: "LCK",
				role: "mid",
				view: "teams",
			}),
		).toBe(false);
		expect(
			parse("content.previousLeaders", {
				league: "LCK",
				role: "mid",
				view: "players",
			}),
		).toBe(true);
	});
});
