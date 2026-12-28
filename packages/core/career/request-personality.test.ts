import {
	PLAYER_PERSONALITY_IDS,
	type PlayerRequest,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decidePlayerOffer } from "../market/decision";
import { marketCareer, marketOf, sign } from "./market.fixtures";
import { offerFrom, playerIn, situationOf } from "./market-people";
import {
	benchedIn,
	missedPostseason,
	wantsRenewal,
} from "./request-thresholds";
import { ask, outlook, windowOf, withMarket } from "./request-wishes";
import { closeRequests, followRequests } from "./requests";

const id = "forge-top" as PlayerRequest["player"];
const game = marketCareer();
const state = marketOf(game);
const top = playerIn(state, id);
if (!top) throw new Error("Missing top");

function sits(missed: number, total: number) {
	const league = state.season.formats[0];
	if (!league) throw new Error("Missing league");
	const records = Array.from({ length: total }, (_, i) => ({
		competition: league.id,
		stage: league.stages.at(-1)?.id,
		teams: ["forge", "shoal"],
		games: [{ lines: i < missed ? [] : [{ player: id }] }],
	}));
	return benchedIn(
		{ ...state.season, records: new Map(records.entries()) } as never,
		"forge",
		999,
	);
}

describe.each(PLAYER_PERSONALITY_IDS)("%s", (personality) => {
	const player = { ...top, personality };
	it("asks strictly beyond his share of missed series", () => {
		const limit = personality === "competitor" ? 2 : 3;
		expect(sits(limit, 6)(id, personality)).toBe(false);
		expect(sits(limit + 1, 6)(id, personality)).toBe(true);
	});
	it("requires more than 125 percent and exactly two years for early renewal", () => {
		expect(wantsRenewal(personality, 1, 100, 0)).toBe(true);
		expect(wantsRenewal(personality, 2, 100, 0)).toBe(false);
		expect(wantsRenewal(personality, 2, 100, 125)).toBe(false);
		expect(wantsRenewal(personality, 2, 100, 126)).toBe(
			personality === "mercenary",
		);
		expect(wantsRenewal(personality, 3, 100, 126)).toBe(false);
	});
	it("only raises the stay threshold after missing both competitions", () => {
		const wantsOut = (treatment: number, missed: boolean) =>
			outlook(
				{
					...state,
					career: withMarket(state.career, { treatment: { [id]: treatment } }),
				},
				player,
				0,
				missed,
			)?.wantsOut;
		let edge = -250;
		while (edge < 250 && wantsOut(edge, false)) edge++;
		expect(wantsOut(edge, false)).toBe(false);
		const extra = personality === "ambitious" ? 10 : 0;
		expect(wantsOut(edge + extra - 1, true)).toBe(true);
		expect(wantsOut(edge + extra, true)).toBe(false);
	});
});

it("keeps the original bench rule for every other personality", async () => {
	await fc.assert(
		fc.property(
			fc.constantFrom(
				...PLAYER_PERSONALITY_IDS.filter((p) => p !== "competitor"),
			),
			fc.integer({ min: 0, max: 30 }),
			fc.integer({ min: 0, max: 30 }),
			(p, missed, played) => {
				expect(sits(missed, missed + played)(id, p)).toBe(missed > played);
			},
		),
	);
});

it("keeps an early request open until a signature and protects its deadline", () => {
	const club = marketCareer({ personality: "mercenary" });
	sign(club, id, { untilSeason: 2027, salary: 20_000 });
	const now = marketOf(club);
	const career = withMarket(now.career, { treatment: { [id]: 100 } });
	const step = ask({ ...now, career }, { benched: () => false });
	const request = step.career.market.requests.find((r) => r.player === id);
	expect(request?.kind).toBe("renew");
	const waiting = followRequests(step.career, step.career);
	expect(waiting.career.market.requests).toContainEqual(request);
	const refused = withMarket(waiting.career, {
		requests: waiting.career.market.requests.map((r) => ({
			...r,
			status: "refused",
		})),
	});
	const again = ask({ ...now, career: refused }, { benched: () => false });
	expect(again.facts.some((fact) => fact.player === id)).toBe(false);
	const end = closeRequests(waiting.career, now.season);
	expect(end.career.market.treatment[id]).toBe(100);
	sign(club, id, { untilSeason: 2028 });
	const signed = followRequests(step.career, {
		...step.career,
		contracts: marketOf(club).career.contracts,
	});
	expect(signed.career.market.requests).toContainEqual({
		...request,
		status: "met",
	});
});

it.each(PLAYER_PERSONALITY_IDS)(
	"keeps only favourable ambition for the loyal player (%s)",
	(personality) => {
		const { season } = state;
		const { content } = season;
		const points = (level: number) => {
			const players = content.content.players.map((p) => ({ ...p, level }));
			const changed = {
				...season,
				content: { ...content, content: { ...content.content, players } },
			};
			return outlook(
				{ ...state, season: changed },
				{ ...top, personality },
				0,
			)?.components.find((c) => c.factor === "ambition")?.points;
		};
		expect(points(80)).toBeGreaterThan(0);
		if (personality === "loyal") expect(points(10)).toBe(0);
		else expect(points(10)).toBeLessThan(0);
	},
);

it("requires league play without a playoff or an international", () => {
	const league = state.season.formats[0];
	if (!league) throw new Error("Missing league");
	const missed = (competition: string, stage: string) =>
		missedPostseason(
			{
				...state.season,
				records: new Map([
					["series", { competition, stage, teams: ["forge"] }],
				]),
			} as never,
			"forge",
		);
	expect(missedPostseason(state.season, "forge")).toBe(false);
	expect(missed(league.id, "regular")).toBe(true);
	expect(missed(league.id, league.stages.at(-1)?.id ?? "")).toBe(false);
	expect(missed("Worlds", "groups")).toBe(false);
});

it("matches the former R1–R3 decision for unaffected personalities", async () => {
	const sub = "forge-sub" as PlayerRequest["player"];
	const clubs = {
		balanced: game,
		homebody: marketCareer({ personality: "homebody" }),
	};
	await fc.assert(
		fc.property(
			fc.constantFrom("balanced" as const, "homebody" as const),
			fc.integer({ min: -100, max: 10 }),
			fc.integer({ min: 0, max: 2 }),
			fc.boolean(),
			fc.boolean(),
			(name, treatment, remaining, sitsOut, missedSeason) => {
				const club = clubs[name];
				sign(club, sub, { untilSeason: 2026 + remaining });
				const now = marketOf(club);
				const current = {
					...now,
					career: withMarket(now.career, { treatment: { [sub]: treatment } }),
				};
				const player = playerIn(current, sub);
				if (!player) throw new Error("Missing substitute");
				const { window } = windowOf(current);
				const view = situationOf(current, player, "forge", window);
				if (!view.current) throw new Error("Missing contract");
				const { salary, yearsAtClub } = view.current;
				const offer = offerFrom(current, player, "forge", {
					id: "stay",
					salary,
					years: 1,
				});
				const old = decidePlayerOffer(
					{ ...view, current: null },
					{
						...offer,
						rules: { minimumSalary: 0, maxRosterSize: Number.MAX_SAFE_INTEGER },
					},
				);
				if (old.answer === "league-rule") throw new Error("Invalid offer");
				const leaves = old.utility + yearsAtClub + treatment < old.threshold;
				const expected = leaves
					? "leave"
					: remaining === 0
						? "renew"
						: sitsOut
							? "minutes"
							: undefined;
				const { facts } = ask(current, {
					benched: () => sitsOut,
					missedSeason,
				});
				expect(facts.find((f) => f.player === sub)?.kind).toBe(expected);
			},
		),
	);
});

it("protects the first season even after missing playoffs", () => {
	const now = marketOf(marketCareer({ personality: "ambitious" }));
	const opening = { benched: () => false, missedSeason: true };
	const asksToLeave = (year: number) => {
		const career = withMarket(now.career, {
			treatment: { [id]: -100 },
			joined: { [id]: year },
		});
		return ask({ ...now, career }, opening).facts.some(
			(fact) => fact.player === id && fact.kind === "leave",
		);
	};
	expect(asksToLeave(now.season.year)).toBe(false);
	expect(asksToLeave(now.season.year - 1)).toBe(true);
});

it("does not count the previous club's split on a new season's signing", () => {
	const now = marketOf(marketCareer({ personality: "competitor" }));
	const sub = "forge-sub" as PlayerRequest["player"];
	const career = withMarket(now.career, {
		joined: { [sub]: now.season.year },
		treatment: { [sub]: 100 },
	});
	const result = ask(
		{ ...now, career },
		{ benched: () => true, missedSeason: true },
	);
	expect(
		result.facts.some((f) => f.player === sub && f.kind === "minutes"),
	).toBe(false);
});

function alreadySigned(personality: "balanced" | "mercenary", years: number) {
	const club = marketCareer({ personality });
	sign(club, id, { untilSeason: 2026 + years });
	const { career, season, day } = marketOf(club);
	const request = {
		player: id,
		kind: "renew",
		status: "open",
		window: 0,
		until: day - 1,
	} as const;
	return { season, saved: withMarket(career, { requests: [request] }) };
}

it("credits a balanced player's renewal when closing the season", () => {
	const { saved, season } = alreadySigned("balanced", 1);
	const closed = closeRequests(saved, season);
	expect(closed.career.market.treatment[id]).toBe(1);
	expect(closed.facts).toContainEqual({
		type: "player.requestResolved",
		player: id,
		kind: "renew",
		answer: "accept",
	});
});

it.each([
	["balanced", 1],
	["mercenary", 2],
] as const)("restores a %s renewal", (personality, years) => {
	const { saved } = alreadySigned(personality, years);
	const { career } = followRequests(saved, saved);
	expect(career.market.requests[0]?.status).toBe("met");
});
