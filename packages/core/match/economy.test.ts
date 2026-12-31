import { type MatchEvent, ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { idiv } from "../math/int";
import { FARM_SHARE, farmed, paidByRole, restOfEvent, split } from "./economy";
import { fictionalMatchContent } from "./fixtures/content";
import { nexusAt } from "./fixtures/nexus";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { playGame } from "./play";

const { economy } = fictionalMatchContent.rules;
const rest = (event: Parameters<typeof restOfEvent>[0], total: number) =>
	restOfEvent(event, total, economy);
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const by = (parts: readonly number[]) =>
	Object.fromEntries(ROLES.map((role, i) => [role, parts[i]])) as Record<
		Role,
		number
	>;

describe("G1 · every gold has an owner (#347)", () => {
	it("split adds up exactly and gives the rest to the largest remainders", async () => {
		await fc.assert(
			fc.property(
				fc.nat(1_000_000),
				fc.array(fc.nat(10_000), { minLength: 1, maxLength: 5 }),
				(total, weights) => {
					const parts = split(total, weights);
					expect(sum(parts)).toBe(sum(weights) === 0 ? 0 : total);
					expect(parts.every((n) => n >= 0)).toBe(true);
				},
			),
		);
		// 10 over five equal parts: nothing left. 7 over three: ties go first.
		expect(split(7, [1, 1, 1])).toEqual([3, 2, 2]);
		expect(split(0, [1, 2])).toEqual([0, 0]);
		expect(split(5, [0, 0])).toEqual([0, 0]);
	});

	it("farm shares are the 100 % of the team", () => {
		expect(sum(Object.values(FARM_SHARE))).toBe(10_000);
	});

	it("the passive income goes by role and the support farms the least", () => {
		const farm = by(farmed(2000));
		expect(sum(Object.values(farm))).toBe(2000);
		expect(farm.support).toBeLessThan(farm.top);
		expect(farm.support).toBeLessThan(farm.jungle);
		expect(farm.bot).toBeGreaterThan(farm.mid);
	});

	it("lane gold goes to the laners; the bottom lane is 80 % ADC, 20 % support", () => {
		expect(
			by(rest({ minute: 9, kind: "lane", zone: "lane-top" }, 150)),
		).toMatchObject({ top: 150, jungle: 0, support: 0 });
		expect(
			by(rest({ minute: 9, kind: "lane", zone: "lane-mid" }, 150)),
		).toMatchObject({ mid: 150, bot: 0 });
		expect(
			by(rest({ minute: 9, kind: "lane", zone: "lane-bot" }, 150)),
		).toEqual({
			top: 0,
			jungle: 0,
			mid: 0,
			bot: 120,
			support: 30,
		});
	});

	it("a plate before 15:00 pays the laners of its lane; a siege from it, the five (#2028)", () => {
		const paid = (minute: number, zone: "lane-top" | "lane-bot") =>
			by(rest({ minute, kind: "siege", zone, tier: 1 }, 120));
		const none = { top: 0, jungle: 0, mid: 0, bot: 0, support: 0 };
		for (const minute of [3, 14, 15]) {
			expect(paid(minute, "lane-top")).toEqual({ ...none, top: 120 });
			expect(paid(minute, "lane-bot")).toEqual({
				...none,
				bot: 96,
				support: 24,
			});
		}
		expect(paid(16, "lane-top")).toEqual({
			top: 24,
			jungle: 24,
			mid: 24,
			bot: 24,
			support: 24,
		});
	});

	it("a tower pays half to its lane and half to the five; the rest, the five", () => {
		const top = by(
			rest({ minute: 20, kind: "tower", zone: "lane-top", tier: 1 }, 550),
		);
		expect(top).toEqual({
			top: 275 + 55,
			jungle: 55,
			mid: 55,
			bot: 55,
			support: 55,
		});
		for (const kind of ["dragon", "baron", "inhibitor", "fight"] as const) {
			expect(
				by(rest({ minute: 20, kind, zone: "pit-dragon" as never }, 200)),
			).toEqual({
				top: 40,
				jungle: 40,
				mid: 40,
				bot: 40,
				support: 40,
			});
		}
		// The plates that go with its fall before 15:00 are its lane's too: all
		// it pays over its own 250, which goes half and half (#2028). They are
		// 90 each at 14:00 (#2270), and 120 in a game saved before it.
		const fall = (minute: number, gold: number) =>
			by(
				rest(
					{
						minute,
						kind: "tower",
						zone: "lane-bot",
						tier: 1,
						plates: { blue: 0, red: 3 },
						firstTower: 300,
					},
					gold + 300,
				),
			);
		expect(fall(15, 520)).toEqual({
			top: 25 + 60,
			jungle: 25 + 60,
			mid: 25 + 60,
			bot: 216 + 100 + 25 + 60,
			support: 54 + 25 + 25 + 60,
		});
		expect(fall(15, 610)).toEqual({
			top: 25 + 60,
			jungle: 25 + 60,
			mid: 25 + 60,
			bot: 288 + 100 + 25 + 60,
			support: 72 + 25 + 25 + 60,
		});
		expect(fall(16, 610)).toEqual({
			top: 61 + 60,
			jungle: 61 + 60,
			mid: 61 + 60,
			bot: 244 + 61 + 60,
			support: 61 + 61 + 60,
		});
		// A nexus tower has no lane: it pays the five.
		expect(
			by(rest({ minute: 20, kind: "tower", zone: "base-red", tier: 4 }, 550)),
		).toMatchObject({ top: 110, support: 110 });
	});
});

describe("G1 · in real games", () => {
	const SEEDS = [1, 2, 3, 7, 11, 42, 99, 123];

	it("the five players add up to the side's gold in every snapshot", () => {
		for (const seed of SEEDS) {
			const { snapshots } = playGame(matchSetup({ seed }));
			for (const snapshot of snapshots) {
				const side = (which: "blue" | "red") =>
					sum(
						snapshot.players
							.slice(which === "blue" ? 0 : 5, which === "blue" ? 5 : 10)
							.map((p) => p.gold),
					);
				expect(side("blue")).toBe(snapshot.blue.gold);
				expect(side("red")).toBe(snapshot.red.gold);
			}
		}
	});

	it("they add up too when the nexus falls at second 0 of a minute", () => {
		// The game ends as that minute begins: neither the side nor its players
		// earn its passive income. A contest of the test drops red's nexus at
		// 25:00, the start of minute 26, whatever the rest of the game does.
		const minute = 26;
		const { events, snapshots } = playMatch(matchSetup({ seed: 0 }), [
			...MATCH_CONTESTS,
			nexusAt(minute),
		]);
		expect(events.at(-1)).toMatchObject({ kind: "nexus", minute, second: 0 });
		const [before, last] = snapshots.slice(-2);
		const gold = (from: number) =>
			sum((last?.players ?? []).slice(from, from + 5).map((p) => p.gold));
		expect(gold(0)).toBe(last?.blue.gold);
		expect(gold(5)).toBe(last?.red.gold);
		expect(last?.blue.gold).toBe(before?.blue.gold);
		expect(last?.red.gold).toBe(before?.red.gold);
	});

	it("a support never out-earns the ADC of their team", () => {
		for (const seed of SEEDS) {
			const { snapshots } = playGame(matchSetup({ seed }));
			const last = snapshots.at(-1);
			for (const [adc, support] of [
				[3, 4],
				[8, 9],
			] as const) {
				expect(last?.players[support]?.gold).toBeLessThan(
					last?.players[adc]?.gold ?? 0,
				);
			}
		}
	});

	it("is deterministic: the same seed gives the same gold and damage", () => {
		const a = playGame(matchSetup({ seed: 5 }));
		const b = playGame(matchSetup({ seed: 5 }));
		expect(a.facts).toEqual(b.facts);
		expect(a.snapshots).toEqual(b.snapshots);
	});
});

/** Plays that pay for their kills and nothing else. */
const ONLY_KILLS: readonly string[] = [
	"dive",
	"fight",
	"gank",
	"invade",
	"kill",
	"roam",
];

/** The kind of a play, with the fight that follows a gank and a denied dive apart. */
const playOf = (
	{ kind, minute, side, initiator }: MatchEvent,
	ganked: number,
) => {
	if (kind === "fight" && minute === ganked) return "gank trade";
	return kind === "dive" && side !== initiator ? "denied dive" : kind;
};

describe("a kill nobody assists pays no assists (#2186)", () => {
	it("nothing of what a play pays for its kills is left without an owner", () => {
		// Between them, these games have a kill nobody assists in every play. If
		// one goes missing, take other seeds.
		const alone = new Set<string>();
		for (const seed of [35, 113, 130]) {
			const setup = matchSetup({ seed });
			const { state, events } = playMatch(setup, MATCH_CONTESTS);
			const { slots, rules } = state.context;
			const { kill, assist } = rules.economy;
			let ganked = 0;
			for (const event of events) {
				const { kills } = event;
				if (event.kind === "gank") ganked = event.minute;
				if (!ONLY_KILLS.includes(event.kind) || event.plates) continue;
				if (kills.some(({ assists }) => assists.length === 0))
					alone.add(playOf(event, ganked));
				const spent = kills.reduce((sum, each) => {
					const { levelGold = 0, discount = 0, assists } = each;
					const price = kill + levelGold - discount;
					const bag =
						assists.length > 0
							? assist + idiv(levelGold, 2) - idiv(discount, 2)
							: 0;
					const first = each.firstBlood;
					return (
						sum +
						price +
						bag +
						(first ? first.killerGold + first.assistGold : 0) +
						(each.shutdown ?? 0)
					);
				}, 0);
				expect(event.gold.blue + event.gold.red, event.kind).toBe(spent);
				const paid = paidByRole(event, slots, rules.economy);
				expect(sum([...paid.blue, ...paid.red])).toBe(spent);
			}
		}
		expect([...alone].sort()).toEqual(
			[...ONLY_KILLS, "denied dive", "gank trade"].sort(),
		);
	});
});
