import { describe, expect, it } from "vitest";
import { noticeOf } from "./index";
import { moved, opened, week, YEAR } from "./news.fixtures";

// Plan 55, §5 (#2090): what an answer left pending ends as news of its own,
// told from its fact and from the money that comes right after it.

const ID = "dilemma-2026-5-forge";
const settled = (change: object) => ({
	...{ type: "dilemma.settled", id: ID, team: "forge" },
	situation: "board-challenge",
	...change,
});
const money = (amount: number, change: object = {}) => ({
	...{ type: "finance.adjusted", team: "forge", season: YEAR + 1 },
	...{ kind: "transfers", amount, dilemma: ID },
	...change,
});
const place = { kind: "place", target: "final" };
const day = { type: "career.dayReached", day: 11 };

describe("the news of how a decision ended", () => {
	it.each([
		["kept", "decisionKept", 260_000],
		["broken", "decisionBroken", -156_000],
	])(
		"tells that a promise was %s, and what it brings",
		(outcome, template, amount) => {
			const { items } = week([
				day,
				settled({ on: place, outcome }),
				money(amount),
				moved("shoal-top", {}),
			]);
			expect(items[0]).toMatchObject({
				...{ class: "decision", template, day: 11 },
				values: { club: "forge", decision: "board-challenge", pledge: place },
				figure: {
					...{ kind: "outcome", outcome },
					amounts: [{ kind: "transfers", season: "next", amount }],
				},
				...{ importance: 2, closeness: "own" },
				link: { to: "team", team: "forge" },
			});
		},
	);

	it.each([
		["won", "decisionWon"],
		["lost", "decisionLost"],
	])("tells that a bet was %s, with its odds", (outcome, template) => {
		const on = { kind: "bet", on: "final", odds: 3100 };
		const { items } = week([day, settled({ on, outcome })]);
		expect(items).toMatchObject([
			{
				template,
				values: { pledge: on },
				figure: { outcome, amounts: [] },
			},
		]);
	});

	it.each([
		["clubLeft", "decisionLeft"],
		["sacked", "decisionSacked"],
		["personLeft", "decisionGone"],
	])("tells why it came to nothing: %s", (reason, template) => {
		const { items } = week([day, settled({ outcome: "void", reason })]);
		expect(items).toMatchObject([
			{
				template,
				values: { decision: "board-challenge" },
				figure: { outcome: "void", amounts: [] },
				closeness: "own",
			},
		]);
		expect(items[0]?.values).not.toHaveProperty("pledge");
	});

	it("names whom the promise was about", () => {
		const on = { kind: "offerRenewal" };
		const { items } = week([
			day,
			settled({ on, outcome: "kept", person: "forge-mid" }),
		]);
		expect(items[0]).toMatchObject({
			values: { player: "forge-mid", pledge: on },
			people: [{ kind: "player", id: "forge-mid" }],
		});
	});

	it("counts only the money that its end moved", () => {
		const { items } = week([
			day,
			money(-90_000, { season: YEAR, kind: "wageCap" }),
			settled({ on: place, outcome: "kept" }),
			money(260_000),
			day,
			money(5_000),
		]);
		expect(items[0]?.figure).toMatchObject({ amounts: [{ amount: 260_000 }] });
	});

	it("is the notice of Home, as anything else of the user", () => {
		const { items } = week([day, settled({ on: place, outcome: "kept" })]);
		expect(noticeOf(opened, items)).toBe(items[0]?.id);
		expect(items[0]?.id).toMatch(/^decision:\d+$/);
	});
});
