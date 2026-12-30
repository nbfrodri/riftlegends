import { expect, it, vi } from "vitest";
import { CROSSING_ROWS } from "../composition/crossings";
import { TEMPLATES } from "../fixtures/identities";
import { playMinute } from "../loop";
import { crossingGain, K9_ROWS, proDraftGain } from "./crossings";
import { scenario } from "./scenarios";

// Keep the pairing logic real. The table records which rows were disabled.
vi.mock("../composition/table", () => ({
	compositionTable: (_setup: unknown, rows: unknown) => rows,
}));
vi.mock("./scenarios", () => ({
	scenario: vi.fn((_delta, seed) => ({ seed })),
	setup: (
		seed: number,
		_draft: unknown,
		_match: unknown,
		blue: unknown,
		red: unknown,
	) => ({ seed, blue, red }),
}));
vi.mock("../fixtures/identities", async (importOriginal) => ({
	...(await importOriginal<typeof import("../fixtures/identities")>()),
	withIdentities: (base: object, blue: unknown, red: unknown) => ({
		...base,
		blue,
		red,
	}),
}));
vi.mock("./pro-crossings", () => ({
	proLines: () => ({
		lines: [
			{ favoured: null },
			{ favoured: "red", roles: { blue: "A", red: "B" } },
			{ favoured: "blue", roles: { blue: "C", red: "D" } },
		],
	}),
}));
vi.mock("../state", () => ({
	createMatch: (setup: object) => ({
		...setup,
		context: { composition: null },
		minute: 0,
		winner: null,
	}),
}));
vi.mock("../loop", () => ({
	MATCH_CONTESTS: [],
	playMinute: vi.fn(),
}));

const entry = K9_ROWS[0] as (typeof K9_ROWS)[number];

it("pairs identical seeds on both sides and subtracts the disabled row", () => {
	vi.clearAllMocks();
	vi.mocked(playMinute).mockImplementation(({ context, ...state }) => {
		const { blue, seed } = state as unknown as { blue: unknown; seed: number };
		const active = context.composition === null;
		// Blue gains twice, red loses once and draws the other comparison.
		const winner =
			active || (blue === TEMPLATES.siege && seed === 8) ? "blue" : "red";
		return { state: { winner } } as ReturnType<typeof playMinute>;
	});
	expect(crossingGain(entry, 2, 7)).toBe(25);
	expect(vi.mocked(scenario).mock.calls).toEqual([
		[0, 7, "control"],
		[0, 8, "control"],
		[0, 7, "control"],
		[0, 8, "control"],
	]);
	expect(playMinute).toHaveBeenNthCalledWith(
		6,
		expect.objectContaining({
			blue: TEMPLATES.siege,
			red: TEMPLATES.collapse,
			context: { composition: "collapseVsSiege" },
		}),
		[],
	);
});

it("skips neutral drafts, switches signs and disables all rows per pair", () => {
	vi.clearAllMocks();
	vi.mocked(playMinute).mockImplementation(({ context, ...state }) => {
		const { seed } = state as unknown as { seed: number };
		const winner = context.composition === null || seed === 3 ? "blue" : "red";
		return { state: { winner } } as ReturnType<typeof playMinute>;
	});
	expect(proDraftGain(2)).toEqual({ games: 4, gain: -25 });
	expect(vi.mocked(scenario).mock.calls).toEqual([
		[0, 0, "real-champions"],
		[0, 1, "real-champions"],
		[0, 2, "real-champions"],
		[0, 3, "real-champions"],
	]);
	expect(playMinute).toHaveBeenNthCalledWith(
		8,
		expect.objectContaining({
			blue: { roles: "C" },
			red: { roles: "D" },
			context: { composition: CROSSING_ROWS },
		}),
		[],
	);
});

it("stops a stalled game before minute 121", () => {
	vi.clearAllMocks();
	vi.mocked(playMinute).mockImplementation(
		(state) =>
			({
				state: { ...state, minute: state.minute + 1 },
			}) as ReturnType<typeof playMinute>,
	);
	expect(() => crossingGain(entry, 1)).toThrow("No nexus fell in 120 minutes");
	expect(playMinute).toHaveBeenCalledTimes(120);
});

it("keeps the K9 floors, ceilings and excluded matchups distinct", () => {
	expect(K9_ROWS.map(({ row, band }) => [row, band?.min, band?.max])).toEqual([
		["collapseVsSiege", 0.5, 10],
		["siegeVsBackline", 0.5, 10],
		["backlineVsCollapse", 0, 1.7],
		["backlineVsDive", 0, 10],
		["backlineVsDive", 0.5, 6.4],
		["diveVsSiege", 0.5, 10],
		["sidelanesVsGroup", 0.5, 10],
		["ambushVsSidelanes", 0.5, 10],
		["ambushVsBlind", undefined, undefined],
		["tempoVsScaling", undefined, undefined],
		["scalingVsTempo", 0, 10],
	]);
});
