import type { PlayerContract } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { type Fact, playToTheEnd, reread } from "./career.fixtures";
import {
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	negotiationOf,
	playDay,
	sign,
	teamOf,
} from "./market.fixtures";

// Plan 17, R5 (#1618): the contracts that end as the preseason opens.

let over: ReturnType<MarketGame["session"]> | undefined;
/**
 * A career at the final stop of 2026, everyone signed until 2028. The season
 * is played once: a session is a value.
 */
function atTheEnd() {
	const game = marketCareer({ answers: true });
	if (over) game.restore(over);
	else {
		playToTheEnd(game, "forge");
		change(game, {
			contracts: careerOf(game).contracts.map((contract) => ({
				...contract,
				untilSeason: 2028,
			})),
		});
		over = game.session();
	}
	return game;
}

/** Opens 2027 with the contracts of `ids` ended in `untilSeason`. */
function nextSeason(ids: readonly string[], untilSeason = 2026) {
	const game = atTheEnd();
	for (const id of ids) sign(game, id, { untilSeason });
	return { game, facts: game.send("career.nextSeason", {}) };
}

const idsOf = (facts: readonly Fact[], type: string) =>
	facts.filter((fact) => fact.type === type).map(({ player }) => player);
const isPlayer = (contract: object): contract is PlayerContract =>
	"player" in contract;
const FORGE = ["top", "jungle", "mid", "bot", "support", "sub"].map(
	(role) => `forge-${role}`,
);

describe("a contract that ends (R5)", () => {
	it("frees a player of the user's whose position someone else covers", () => {
		const { game, facts } = nextSeason(["forge-sub"]);
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "contract.expired",
				day: -1,
				player: "forge-sub",
				team: "forge",
			}),
		);
		expect(teamOf(game, "forge-sub")).toBeNull();
		expect(contractIn(game, "forge-sub")).toBeUndefined();
	});

	it("lasts through its last season", () => {
		const { game, facts } = nextSeason(["forge-sub"], 2027);
		expect(idsOf(facts, "contract.expired")).toEqual([]);
		expect(contractIn(game, "forge-sub")?.untilSeason).toBe(2027);
	});

	it("never leaves the user's club without a position", () => {
		const { game, facts } = nextSeason(FORGE);
		// Of the two tops, the starter stays.
		expect(idsOf(facts, "contract.expired")).toEqual(["forge-sub"]);
		expect(idsOf(facts, "contract.renewed").sort()).toEqual(
			FORGE.filter((id) => id !== "forge-sub").sort(),
		);
		for (const id of FORGE.slice(0, 5))
			expect(contractIn(game, id)?.untilSeason).toBe(2027);
	});

	it("keeps the substitute's own contract from covering a mid laner", () => {
		const { facts } = nextSeason(["forge-mid"]);
		expect(idsOf(facts, "contract.expired")).toEqual([]);
		expect(idsOf(facts, "contract.renewed")).toEqual(["forge-mid"]);
	});

	it("frees the starter when the substitute is under contract", () => {
		const { game, facts } = nextSeason(["forge-top"]);
		expect(idsOf(facts, "contract.expired")).toEqual(["forge-top"]);
		expect(teamOf(game, "forge-sub")).toBe("forge");
	});

	it("is extended a season by an AI club, for no less than before", () => {
		const game = atTheEnd();
		sign(game, "shoal-top", { untilSeason: 2026, salary: 9_000_000 });
		sign(game, "shoal-sub", { untilSeason: 2026, salary: 1_000 });
		const facts = game.send("career.nextSeason", {});
		expect(idsOf(facts, "contract.renewed").sort()).toEqual([
			"shoal-sub",
			"shoal-top",
		]);
		const renewals = facts.filter(({ type }) => type === "contract.renewed");
		expect(renewals.map(({ day }) => day)).toEqual([-1, -1]);
		expect(contractIn(game, "shoal-top")).toMatchObject({
			salary: 9_000_000,
			untilSeason: 2027,
		});
		expect(contractIn(game, "shoal-sub")?.salary).toBeGreaterThan(1_000);
		expect(teamOf(game, "shoal-sub")).toBe("shoal");
	});

	it("leaves whoever is for sale so when it is only extended (#1882)", () => {
		const game = atTheEnd();
		for (const id of ["forge-mid", "forge-sub"]) {
			sign(game, id, { untilSeason: 2026 });
			game.send("market.setListed", { player: id, listed: true });
		}
		const facts = game.send("career.nextSeason", {});
		expect(idsOf(facts, "contract.renewed")).toContain("forge-mid");
		expect(idsOf(facts, "contract.expired")).toEqual(["forge-sub"]);
		expect(careerOf(game).market.listed).toEqual(["forge-mid"]);
	});

	it("is extended in every club once the user has none", () => {
		const game = atTheEnd();
		sign(game, "forge-sub", { untilSeason: 2026 });
		change(game, { sacked: { season: 2026, reason: "trust" } as never });
		const facts = game.send("career.nextSeason", {});
		expect(idsOf(facts, "contract.expired")).toEqual([]);
		expect(teamOf(game, "forge-sub")).toBe("forge");
	});

	it("ends before the user acts, and the free agent chooses after", () => {
		const { game } = nextSeason(["forge-sub"]);
		for (const role of ["mid", "bot", "support"])
			sign(game, `forge-${role}`, { salary: 20_000 });
		const offer = { player: "forge-sub", fee: 0, salary: 900_000, years: 2 };
		game.send("market.offer", offer);
		expect(negotiationOf(game, "forge-sub")).toMatchObject({
			kind: "sign",
			status: "interested",
		});
		expect(teamOf(game, "forge-sub")).toBeNull();
		playDay(game);
		expect(teamOf(game, "forge-sub")).toBe("forge");
		expect(contractIn(game, "forge-sub")?.untilSeason).toBe(2028);
	});

	it("forgets what an unsettled player held against the club he leaves", () => {
		const game = atTheEnd();
		const { market } = careerOf(game);
		const id = "forge-sub" as PlayerContract["player"];
		change(game, {
			market: {
				...market,
				unsettled: [id],
				joined: { [id]: 2025 },
				listed: [id],
				treatment: { [id]: -2 },
			},
		});
		sign(game, id, { untilSeason: 2026 });
		game.send("career.nextSeason", {});
		expect(careerOf(game).market).toMatchObject({
			unsettled: [],
			joined: {},
			listed: [],
			treatment: {},
		});
	});

	it("leaves a season to play, saved and read back (#1613)", () => {
		// As a career from before contracts ended: all of them did, years ago.
		const game = atTheEnd();
		change(game, {
			contracts: careerOf(game).contracts.map((contract) => ({
				...contract,
				untilSeason: 2025,
			})),
		});
		const facts = game.send("career.nextSeason", {});
		expect(idsOf(facts, "contract.expired")).toEqual(["forge-sub"]);
		const signed = careerOf(game).contracts.filter(isPlayer);
		expect(signed.every(({ untilSeason }) => untilSeason === 2027)).toBe(true);
		const { state } = game.session();
		expect(reread(state).career?.contracts).toEqual(careerOf(game).contracts);
		expect(reread(state).career?.market).toEqual(careerOf(game).market);
		playToTheEnd(game, "forge");
		expect(game.query("season.overview", {}).day).toBeNull();
	});
});
