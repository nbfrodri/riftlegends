import type { MatchEvent } from "@rift-legends/contracts";
import { expect, it, vi } from "vitest";
import timelines from "../../content/real/timelines.json";
import { varietyLines, varietyOf } from "./variety";

vi.mock("../../content/real/pro-plays.json", () => ({
	default: {
		games: { A: 2, B: 3 },
		sieges: { rate: [[3], [5]], pokes: [4, 3] },
		dives: { outcomes: [5, 1, 2] },
		invades: { minutes: [1, 2], level1: { games: 1 } },
		roams: { plays: [4, 2] },
	},
}));

const death = { killer: "b", victim: "r", assists: [] };
const event = (
	minute: number,
	second: number,
	over: Partial<MatchEvent> = {},
) =>
	({
		kind: "siege",
		zone: "lane-top",
		side: "blue",
		minute,
		second,
		kills: [],
		...over,
	}) as MatchEvent;
const measure = (...events: MatchEvent[]) =>
	varietyOf(events, new Map([["r", "top"]]), new Map());

it("orders deaths, chains 15 s gaps and splits at 16 s and 14:00", () => {
	const hunt = { kind: "kill" as const, kills: [death] };
	expect(
		measure(
			event(15, 0, { ...hunt, kind: "roam" }),
			event(14, 44, { ...hunt, kind: "invade" }),
			event(13, 58, hunt),
			event(14, 13, {
				kind: "gank",
				kills: [death, { ...death, fightSecond: 15 }],
			}),
		),
	).toMatchObject({
		moments: 3,
		momentsBefore14: 2,
		singleBefore14: 1,
		singleFrom14: 1,
		hunted: ["top"],
		gankKills: 2,
		roams: 1,
		invades: 1,
	});
});

it("adds both sides in half-open plate spans and leaves the last open", () => {
	const plates = { blue: 1, red: 2 };
	const result = measure(
		event(5, 59, { plates }),
		event(6, 0, { plates }),
		event(6, 1, { plates }),
		event(36, 0, { plates }),
		event(42, 0, { plates }),
	);
	expect(result.plates).toEqual([3, 6, 0, 0, 0, 0, 0, 6]);
	expect(result.kinds).toEqual({ siege: 5 });
});

it("uses the first nearby objective strictly after a siege through 90 s", () => {
	expect(
		measure(
			event(15, 59),
			event(16, 0),
			event(16, 0, { kind: "herald" }),
			event(16, 1, { kind: "dragon" }),
			event(17, 30, { kind: "baron", side: "red" }),
			event(21, 0, { zone: "lane-mid" }),
			event(21, 1, { kind: "dragon" }),
			event(21, 2, { kind: "baron", side: "red" }),
			event(31, 0, { zone: "lane-bot" }),
			event(31, 1, { kind: "baron" }),
			event(32, 31, { kind: "elder" }),
		),
	).toMatchObject({ sieges: 3, pokes: 2, pokesWon: 1 });
});

it("separates sweeps on either side, splits and absent grubs", () => {
	const grubs = (blue: number, red: number) =>
		measure(event(9, 0, { kind: "grub", grubs: { blue, red } })).grubs;
	expect([grubs(3, 0), grubs(0, 3), grubs(1, 2), measure().grubs]).toEqual([
		"sweep",
		"sweep",
		"split",
		"none",
	]);
});

it("reports game means, percentiles and pooled ratios with distinct denominators", () => {
	const empty = measure();
	const sample = [
		{
			...empty,
			moments: 10,
			momentsBefore14: 6,
			singleBefore14: 2,
			singleFrom14: 1,
			proGankKills: 4,
			loneGankKills: 1,
			gankKills: 5,
			ownJungleKills: 2,
			invades: 3,
			roamKills: 1,
			roams: 2,
			dives: 3,
			divesDenied: 1,
			diveKills: 3,
			diverDeaths: 1,
			sieges: 5,
			pokes: 2,
			pokesWon: 1,
			deathsBefore2: 2,
			plates: [2, 1],
			grubs: "split" as const,
		},
		empty,
	];
	const lines = varietyLines(sample, timelines.variety);
	expect(lines.map((line) => line[1])).toEqual([
		"3.00 (0–6)",
		"5.00 (0–10)",
		"1.00 (0–2)",
		"0.50 (0–1)",
		"2.00 (0–4)",
		"2.50 (0–5)",
		"25.0",
		"1.50 (0–3)",
		"0.50 / 75.0",
		"1.50 / 33.3",
		"50.0",
		"1.00 (0–2)",
		"1.50",
		"0.50 (0–1)",
		"1.00",
		"1.50 (0–3)",
		"1.00",
		"0.50",
		"0.00",
		"0.00",
		"0.00",
		"0.00",
		"0.00",
		"0.00",
		"2.50",
		"40.0 / 50.0",
		"0.0 / 50.0 / 50.0",
	]);
	expect(lines.map((line) => line[2])).toEqual([
		"4.25 (2–7)",
		"13.34 (9–18)",
		"2.82 (1–5)",
		"4.20 (2–7)",
		"1.90 (0–4)",
		"—",
		"54.5",
		"3.04 (1–6)",
		"0.35 / 89.74",
		"1.60 / 25.0",
		"4.5",
		"0.77 (0–2)",
		"0.80",
		"1.27 (0–3)",
		"1.20",
		"55.10 (44–69)",
		"0.81",
		"3.79",
		"7.71",
		"12.48",
		"10.44",
		"10.44",
		"6.38",
		"3.06",
		"1.60",
		"50.0 / 75.0",
		"75.6 / 23.42 / 0.99",
	]);
});

it("counts denied dives separately from successful ones", () => {
	const kind = "dive";
	expect(
		measure(
			event(6, 1, { kind, initiator: "red" }),
			event(8, 1, { kind, initiator: "blue" }),
		),
	).toMatchObject({ dives: 2, divesDenied: 1 });
});

it("uses zero for ratios with no sieges or dives in a played game", () => {
	const lines = varietyLines([measure()], timelines.variety);
	expect(lines[8]?.[1]).toBe("0.00 / 0.0");
	expect(lines[9]?.[1]).toBe("0.00 / 0.0");
	expect(lines[25]?.[1]).toBe("0.0 / 0.0");
});
