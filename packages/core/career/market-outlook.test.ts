import { type MarketOutlook, marketOutlook } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { idiv } from "../math/int";
import { careerCore } from "./career.fixtures";
import {
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	marketOf,
	offerBy,
	sign,
} from "./market.fixtures";
import { leagueOf } from "./market-people";
import { fairSalary } from "./market-value";
import { clubOverview, playerRow } from "./market-views.fixtures";
import { closeWindows, signStaff, staffMarket } from "./staff-market.fixtures";

// Plan 17, F1 to F3 (#1885): what a player minds of the user's club, with the
// terms he has now, and what can be done with him.

const SUB = "shoal-sub";
const OWN = "forge-sub";
const refusal = (code: string, params = {}) => ({ code, params });

const askFor = (game: MarketGame, player: string) =>
	marketOutlook.nullable().parse(game.query("market.outlook", { player }));
function outlookOf(game: MarketGame, player: string): MarketOutlook {
	const view = askFor(game, player);
	if (!view) throw new Error(`nothing of ${player}`);
	return view;
}
const reasonOf = (
	game: MarketGame,
	player: string,
	factor: MarketOutlook["reasons"][number]["factor"],
) => outlookOf(game, player).reasons.find((reason) => reason.factor === factor);
const signOf = (points: number) => (points < 0 ? -1 : points > 0 ? 1 : 0);
const effects = (view: MarketOutlook) =>
	Object.fromEntries(
		view.reasons.map(({ factor, effect }) => [factor, effect]),
	);

describe("the six reasons", () => {
	it("weigh as much as his personality says", () => {
		const weights = (personality: "loyal" | "balanced") =>
			outlookOf(marketCareer({ personality }), SUB).reasons.map(
				({ factor, weight }) => [factor, weight],
			);
		expect(new Map(weights("balanced") as never)).toEqual(
			new Map([
				["money", 1],
				["ambition", 1],
				["minutes", 1],
				["home", 1],
				["loyalty", 1],
				["stability", 1],
			]),
		);
		expect(weights("loyal")).toContainEqual(["loyalty", 2]);
	});

	it("say what the breakdown of the same offer says", () => {
		const game = marketCareer();
		sign(game, SUB, { salary: 100_000, untilSeason: 2027, buyout: 1_000 });
		const { reasons } = outlookOf(game, SUB);
		const { transfers } = clubOverview(game).limits;
		expect(transfers).toBeGreaterThan(1_000);
		const facts = game.send("market.offer", {
			player: SUB,
			fee: 1_000,
			salary: 100_000,
			years: 2,
		});
		const { components } = facts.find(
			({ by }) => by === "player",
		) as unknown as {
			components: { factor: string; weight: number; points: number }[];
		};
		for (const { factor, weight, effect, estimated } of reasons) {
			const told = components.find((one) => one.factor === factor);
			expect(told?.weight).toBe(weight);
			if (!estimated)
				expect([factor, signOf(told?.points ?? 0)]).toEqual([
					factor,
					signOf(effect),
				]);
		}
	});

	it("are more against him the better the one ahead of him is", () => {
		const game = marketCareer();
		// Forge has a top and a substitute as good as him.
		const { here, now } = outlookOf(game, SUB);
		expect(here.rival).toMatch(/^forge-/);
		expect(now?.rival).toBe("shoal-top");
	});

	it("his seasons at the club count for it and against the user's", () => {
		const game = marketCareer({ personality: "loyal" });
		const joined = { [SUB]: 2021, [OWN]: 2021 } as never;
		expect(reasonOf(game, SUB, "loyalty")?.effect).toBe(0);
		change(game, { market: { ...careerOf(game).market, joined } });
		expect(reasonOf(game, SUB, "loyalty")?.effect).toBe(-3);
		expect(reasonOf(game, OWN, "loyalty")?.effect).toBe(3);
		expect(outlookOf(game, SUB).now).toMatchObject({
			seasons: 5,
			countedSeasons: 5,
		});
	});

	it("a contract that ends is seen with one more year, which he likes or not", () => {
		const game = marketCareer();
		sign(game, SUB, { untilSeason: 2028 });
		expect(reasonOf(game, SUB, "stability")?.effect).toBe(0);
		sign(game, SUB, { untilSeason: 2026 });
		const { prefers } = outlookOf(game, SUB);
		expect(reasonOf(game, SUB, "stability")?.effect).toBe(
			prefers === "long" ? 2 : -2,
		);
	});

	it("the year more of a contract that ends is no more money", () => {
		const game = marketCareer();
		const { min = 0, max = 0 } = playerRow(game, SUB)?.value ?? {};
		const league = leagueOf(marketOf(game), "shoal");
		const salary = fairSalary(idiv(min + max, 2), league);
		for (const untilSeason of [2025, 2026, 2027, 2028]) {
			sign(game, SUB, { salary, untilSeason });
			expect([untilSeason, reasonOf(game, SUB, "money")?.effect]).toEqual([
				untilSeason,
				0,
			]);
		}
	});

	it("a free agent whose age is not on record is an estimate", () => {
		const estimatedIf = (birthDate: string | undefined) => {
			const game = marketCareer({ free: true });
			const { season } = careerOf(game);
			if (!season.season) throw new Error("no season");
			const { content } = season.season;
			const { roster } = content;
			if (!roster?.players) throw new Error("nobody has moved");
			const players = roster.players.map(({ birthDate: _, ...player }) => ({
				...player,
				...(birthDate && { birthDate }),
			}));
			change(game, {
				season: {
					...season,
					season: {
						...season.season,
						content: { ...content, roster: { ...roster, players } },
					},
				},
			});
			return reasonOf(game, SUB, "stability")?.estimated;
		};
		expect(estimatedIf("2003-05-01")).toBe(false);
		expect(estimatedIf(undefined)).toBe(true);
	});

	it("a free agent has no terms to compare, nor a club to leave", () => {
		const view = outlookOf(marketCareer({ free: true }), SUB);
		expect(view.now).toBeNull();
		expect(effects(view)).toMatchObject({ money: 0, loyalty: 0, stability: 0 });
	});
});

describe("what it must not tell", () => {
	it("of another club's player it does not count what the user cannot see", () => {
		const game = marketCareer({ personality: "loyal" });
		const before = outlookOf(game, SUB);
		expect(reasonOf(game, SUB, "loyalty")?.estimated).toBe(true);
		const { market } = careerOf(game);
		change(game, {
			market: {
				...market,
				treatment: { [SUB]: 3 } as never,
				unsettled: [SUB] as never,
			},
		});
		expect(outlookOf(game, SUB)).toEqual(before);
	});

	it("of the user's own, how they treated him counts and is no estimate", () => {
		const game = marketCareer({ personality: "loyal" });
		const { market } = careerOf(game);
		change(game, { market: { ...market, treatment: { [OWN]: -2 } as never } });
		expect(reasonOf(game, OWN, "loyalty")).toMatchObject({
			effect: -2,
			estimated: false,
		});
	});

	it("the money comes from the range on screen, not from his value", () => {
		const centres = Array.from({ length: 12 }, (_, seed) => {
			const game = marketCareer({ seed: seed + 1 });
			const { min = 0, max = 0 } = playerRow(game, SUB)?.value ?? {};
			const centre = idiv(min + max, 2);
			const league = leagueOf(marketOf(game), "shoal");
			const effectAt = (salary: number) => {
				sign(game, SUB, { salary, untilSeason: 2027 });
				return reasonOf(game, SUB, "money");
			};
			const fair = fairSalary(centre, league);
			expect(effectAt(fair)).toMatchObject({ effect: 0, estimated: true });
			expect(effectAt(3 * fair)?.effect).toBe(3);
			expect(effectAt(1)?.effect).toBe(-3);
			return centre;
		});
		expect(new Set(centres).size).toBeGreaterThan(1);
	});

	it("does not move with the hidden margin of each window", () => {
		const effectsWith = (seed: number) => {
			const { reasons, ...rest } = outlookOf(marketCareer({ seed }), SUB);
			const known = reasons.filter(({ factor }) => factor !== "money");
			return { ...rest, known };
		};
		const first = effectsWith(1);
		for (const seed of [2, 3, 4, 5]) expect(effectsWith(seed)).toEqual(first);
	});

	it("changes nothing, however many times it is asked", () => {
		const game = marketCareer();
		const before = game.session();
		const saved = JSON.stringify(careerOf(game).market);
		expect(outlookOf(game, SUB)).toEqual(outlookOf(game, SUB));
		expect(game.session()).toBe(before);
		expect(JSON.stringify(careerOf(game).market)).toBe(saved);
	});
});

describe("what can be done (F2, F3)", () => {
	it("with another club's: an offer or his clause", () => {
		const game = marketCareer();
		const { transfers } = clubOverview(game).limits;
		sign(game, SUB, { buyout: transfers });
		const none = { renew: null, sell: null, release: null };
		expect(outlookOf(game, SUB).actions).toEqual({
			offer: { refusal: null },
			clause: { refusal: null },
			...none,
		});
		sign(game, SUB, { buyout: transfers + 7 });
		expect(outlookOf(game, SUB).actions).toEqual({
			offer: { refusal: null },
			clause: { refusal: refusal("over-budget", { by: 7 }) },
			...none,
		});
	});

	it("with a free agent: only an offer", () => {
		const game = marketCareer({ free: true });
		expect(outlookOf(game, SUB).actions).toEqual({
			offer: { refusal: null },
			clause: null,
			renew: null,
			sell: null,
			release: null,
		});
	});

	it("with the user's own: renew, sell and release, and what that costs", () => {
		const game = marketCareer();
		const { salary } = contractIn(game, OWN) ?? {};
		expect(outlookOf(game, OWN).actions).toEqual({
			offer: null,
			clause: null,
			renew: { refusal: null },
			sell: { refusal: null },
			release: { refusal: null, cost: salary },
		});
	});

	it("releasing is refused exactly as the command does", () => {
		const cases: ((game: MarketGame) => string)[] = [
			() => OWN,
			() => "forge-mid",
			(game) => {
				closeWindows(game);
				return OWN;
			},
			(game) => {
				sign(game, OWN, {
					salary: clubOverview(game).limits.transfers + 3,
				});
				return OWN;
			},
			(game) => {
				sign(game, OWN, { untilSeason: 2025 });
				return OWN;
			},
			(game) => {
				sign(game, OWN, { buyout: 2_000 });
				offerBy(game, {
					from: "shoal",
					player: OWN as never,
					fee: 2_000,
					salary: 20_000,
					years: 2,
				});
				return OWN;
			},
		];
		const codes = cases.map((prepare) => {
			const game = marketCareer();
			const player = prepare(game);
			const { release } = outlookOf(game, player).actions;
			const paid = clubOverview(game).limits.transfers;
			const answer = game.attempt("contract.release", { player });
			expect(release?.refusal).toEqual(answer.ok ? null : answer.error);
			if (answer.ok)
				expect(release?.cost).toBe(paid - clubOverview(game).limits.transfers);
			return release?.refusal?.code ?? "released";
		});
		expect(codes).toEqual([
			"released",
			"roster-minimum",
			"window-closed",
			"over-budget",
			"released",
			"wrong-action",
		]);
	});

	it("nobody can buy the user's own whose contract is over", () => {
		const game = marketCareer();
		sign(game, OWN, { untilSeason: 2025 });
		const over = { refusal: refusal("wrong-action") };
		expect(outlookOf(game, OWN).actions).toMatchObject({
			sell: over,
			renew: { refusal: null },
		});
		// As another club finds on offering for him.
		closeWindows(game);
		expect(outlookOf(game, OWN).actions.sell).toEqual(over);
	});

	it("with the market closed nobody buys, and a renewal still goes on", () => {
		const game = marketCareer();
		closeWindows(game);
		const closed = { refusal: refusal("window-closed") };
		expect(outlookOf(game, OWN).actions).toMatchObject({
			renew: { refusal: null },
			sell: closed,
			release: closed,
		});
		expect(outlookOf(game, SUB).actions).toMatchObject({
			offer: closed,
			clause: closed,
		});
	});

	it("nothing while a day is half played, as the commands say", () => {
		const game = marketCareer();
		for (let day = 0; !game.season()?.season?.pending && day < 60; day++)
			game.send("season.playDay", {
				day: Number(game.query("season.overview", {}).day),
			});
		expect(game.season()?.season?.pending).toBeTruthy();
		const halted = { refusal: refusal("wrong-action") };
		expect(outlookOf(game, OWN).actions).toMatchObject({
			renew: halted,
			sell: halted,
			release: halted,
		});
	});

	it("a contract with more seasons than an offer can have is not renewed", () => {
		const game = marketCareer();
		sign(game, OWN, { untilSeason: 2029 });
		expect(outlookOf(game, OWN).actions.renew).toEqual({
			refusal: refusal("invalid-command", { path: "years" }),
		});
		expect(reasonOf(game, OWN, "stability")?.effect).toBe(0);
	});

	it("whoever works for a club as staff cannot be signed as a player", () => {
		const game = staffMarket();
		signStaff(game, SUB, { untilSeason: 2027 });
		expect(outlookOf(game, SUB).actions.offer).toEqual({
			refusal: refusal("invalid-command", { path: "player" }),
		});
	});
});

describe("with nobody to answer for", () => {
	it("is null without a career, a club of the user or the player", () => {
		expect(askFor(careerCore(), SUB)).toBeNull();
		const game = marketCareer();
		expect(askFor(game, "nobody")).toBeNull();
		change(game, { sacked: { season: 2026, reason: "trust" as never } });
		expect(askFor(game, SUB)).toBeNull();
	});
});
