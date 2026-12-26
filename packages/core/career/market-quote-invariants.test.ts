import { type ClubLimits, MAX_CONTRACT_MONEY } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, expect, it } from "vitest";
import { max } from "../math/int";
import type { Fact } from "./career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	type MarketGame,
	offerBy,
	onDay,
	sign,
} from "./market.fixtures";
import { personOf } from "./market-deals";
import { clubOverview, quoteOf } from "./market-views.fixtures";
import { closeWindows, signStaff, staffMarket } from "./staff-market.fixtures";

// Plan 17, market screen, Q6 (#1881): whatever the user is about to send, for
// a player or for the staff, the quote refuses it exactly when the command
// does, with the same error, and what it says is left is what is left.

const PLAYERS = [
	"breakwater-sub",
	"breakwater-top",
	"sunspoke-sub",
	"shoal-mid",
	"shoal-sub",
	"forge-sub",
	"forge-mid",
	"nobody",
];
const PEOPLE = ["ana", "cy", "flo", "gus", "shoal-sub", "kit", "lou"];
/** Some figures land on the last dollar that is left, or on the next one. */
const figure = fc.oneof(
	fc.record({ edge: fc.integer({ min: -1, max: 1 }) }),
	fc.integer({ min: 0, max: 900_000 }),
	fc.constantFrom(0, 19_999, 20_000, 300_000, MAX_CONTRACT_MONEY),
);
const years = fc.constantFrom(1, 2, 3);
const step = fc.oneof(
	{
		weight: 6,
		arbitrary: fc.record({
			do: fc.constant("player" as const),
			player: fc.constantFrom(...PLAYERS),
			free: fc.boolean(),
			fee: figure,
			salary: figure,
			years,
		}),
	},
	{
		weight: 5,
		arbitrary: fc.record({
			do: fc.constant("staff" as const),
			staff: fc.constantFrom(...PEOPLE),
			post: fc.option(
				fc.constantFrom(
					{ role: "headCoach" },
					{ role: "analyst", slot: 1 },
					{ role: "analyst", slot: 2 },
				),
				{ nil: undefined, freq: 3 },
			),
			salary: figure,
			years,
		}),
	},
	fc.record({
		do: fc.constant("rival" as const),
		player: fc.constantFrom("forge-sub", "sunspoke-sub"),
		salary: fc.integer({ min: 20_000, max: 900_000 }),
	}),
	fc.record({
		do: fc.constantFrom(
			"close" as const,
			"expire" as const,
			"last season" as const,
			"clause" as const,
			"sacked" as const,
			"ended" as const,
		),
	}),
);
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never;
type Offer = Extract<Step, { do: "player" | "staff" }>;

/** What the user would send, with the edges of what is left now. */
function payloadOf(game: MarketGame, offer: Offer) {
	const { sacked, ended } = careerOf(game);
	const live = !sacked && !ended;
	const left = live ? clubOverview(game).limits : { transfers: 0, wages: 0 };
	const own = (id: string) =>
		id.startsWith("forge") ? (contractIn(game, id)?.salary ?? 0) : 0;
	const at = (value: typeof offer.salary, room: number) =>
		typeof value === "number" ? value : max(0, room + value.edge);
	if (offer.do === "staff") {
		const { staff, post, salary, years } = offer;
		return {
			kind: "staff.offer",
			payload: {
				staff,
				...(post && { post }),
				salary: at(salary, left.wages),
				years,
			},
		};
	}
	const { player, free, fee, salary, years } = offer;
	return {
		kind: "market.offer",
		payload: {
			player,
			fee: free ? 0 : at(fee, left.transfers),
			salary: at(salary, left.wages + own(player)),
			years,
		},
	};
}

/** The last season of whoever `offer` is for. */
function lastSeasonOf(game: MarketGame, offer: Offer) {
	const id = offer.do === "staff" ? offer.staff : offer.player;
	return careerOf(game).contracts.find((own) => personOf(own) === id)
		?.untilSeason;
}

/** Changes the market around the user. */
function turn(game: MarketGame, next: Exclude<Step, Offer>) {
	switch (next.do) {
		case "rival": {
			const { player, salary } = next;
			try {
				offerBy(game, {
					from: "shoal",
					player,
					salary,
					fee: 1_000,
					years: 2,
				} as Parameters<typeof offerBy>[1]);
			} catch (error) {
				expect(error).not.toBeInstanceOf(RangeError);
			}
			return;
		}
		case "close":
			return closeWindows(game);
		case "expire":
			return sign(game, "shoal-mid", { untilSeason: 2025 });
		case "last season":
			// A renewal for one year would add nothing to these two.
			sign(game, "forge-mid", { untilSeason: 2026 });
			return signStaff(game, "ana", { untilSeason: 2026 });
		case "clause":
			return sign(game, "breakwater-sub", { buyout: 100_000_000 });
		case "sacked":
			return change(game, {
				sacked: { season: 2026, reason: "trust" as never },
			});
		case "ended":
			return change(game, { ended: "unemployed" });
	}
}

/**
 * What is left, and how many players and wages it takes: an offer that waits
 * holds what a signed one spends.
 */
function committed({ limits }: { limits: ClubLimits | undefined }) {
	if (!limits) throw new Error("no limits");
	const { reserved, roster, ...left } = limits;
	return { ...left, players: roster.players + reserved.players };
}

let game: ReturnType<typeof staffMarket>;
let opened: ReturnType<MarketGame["session"]>;
const seen = new Set<string>();
beforeAll(() => {
	game = staffMarket();
	game.move({
		type: "contract.released",
		player: "sunspoke-sub",
		team: "sunspoke",
	});
	onDay(game, 0);
	opened = game.session();
});

it.each([1881, 1882, 1883, 1884])(
	"says what the command would do (%i)",
	async (seed) => {
		await fc.assert(
			fc.property(fc.array(step, { minLength: 1, maxLength: 12 }), (steps) => {
				game.restore(opened);
				for (const next of steps) {
					if (next.do !== "player" && next.do !== "staff") {
						turn(game, next);
						continue;
					}
					const { kind, payload } = payloadOf(game, next);
					const { refusal, offer } = quoteOf(game, payload);
					if (
						offer?.kind === "renew" &&
						next.years === 1 &&
						lastSeasonOf(game, next) === 2026
					) {
						// It would add nothing to a contract that ends this season (R1).
						expect(refusal).not.toBeNull();
						if (refusal?.params.path === "years")
							seen.add(`short renewal (${next.do})`);
					}
					const answer = game.attempt(kind, payload);
					expect(refusal).toEqual(answer.ok ? null : answer.error);
					seen.add(refusal?.code ?? "sent");
					if (!answer.ok) continue;
					const facts = answer.facts as Fact[];
					expect(facts[0]).toMatchObject({
						kind: offer?.kind,
						round: offer?.round,
						fee: offer?.fee,
					});
					const clause = Number(facts[0]?.buyout);
					expect(offer?.buyout.min).toBeLessThan(clause);
					expect(offer?.buyout.max).toBeGreaterThan(clause);
					const last = answersIn(facts).at(-1)?.answer;
					if (last !== "accept" && last !== "interested") continue;
					seen.add(String(last));
					expect(committed(clubOverview(game))).toEqual(
						committed({ limits: offer?.limits }),
					);
				}
			}),
			{ numRuns: 60, seed },
		);
	},
);

it("reaches every reason", () => {
	expect([...seen].sort()).toEqual([
		"accept",
		"career-ended",
		"interested",
		"invalid-command",
		"league-rule",
		"negotiation-over",
		"over-budget",
		"over-wage-cap",
		"roster-minimum",
		"sent",
		"short renewal (player)",
		"short renewal (staff)",
		"window-closed",
		"wrong-action",
	]);
});
