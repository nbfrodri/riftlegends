import { describe, expect, it } from "vitest";
import {
	clubs,
	earlierFormats,
	lastStage,
	resultsOf,
	seasonGraph,
} from "./region-seats.fixtures";
import { stageDestinations } from "./stage-destinations";

// What «Destino» says of the extra Worlds places (plan 12, W7; #2034).

const LCK = clubs.get("LCK") as string[];
const LPL = clubs.get("LPL") as string[];
const LEC = clubs.get("LEC") as string[];

/** The LCK champion of the MSI, then the LPL. */
const MSI = [LCK[0], LPL[0], LCK[1], LEC[0]] as string[];

/** Where the last stage of `league` leads, its table in the order of `ids`. */
function destinations(
	league: string,
	ids: readonly string[],
	msi?: readonly string[],
	formats?: readonly unknown[],
) {
	const graph = seasonGraph(formats);
	const key = lastStage(graph, league);
	const outcomes = resultsOf(graph, msi, ids.length ? { [league]: ids } : {});
	const rows = ids.length ? (outcomes.get(key)?.standings.rows ?? []) : [];
	if (!ids.length) outcomes.delete(key);
	const ref = graph.nodes.get(key)?.ref;
	if (!ref) throw new Error(key);
	return stageDestinations({ graph, outcomes }, ref, rows);
}

const worlds = (from: number, to = from) => ({
	from,
	to,
	competition: "worlds",
});
const byChampion = { by: "msi", won: { team: LCK[0], champion: true } };
const bySecond = { by: "msi", won: { team: LPL[0], champion: false } };

describe.each([
	["not started", (_: readonly string[]) => []],
	["with its table", (ids: readonly string[]) => ids.slice(0, 6)],
])("the last stage of a league, %s (W7)", (_, table) => {
	it("has one place at stake until the MSI ends", () => {
		expect(destinations("LCK", table(LCK))).toEqual([
			worlds(1, 3),
			{ ...worlds(4), extra: { by: "msi" } },
		]);
	});

	it("tells the place the champion won, and the one of the second region", () => {
		// Without its table, the champion can still end below and take it.
		const { won, ...by } = byChampion;
		const open = { ...by, won: { ...won, open: true } };
		expect(destinations("LCK", table(LCK), MSI)).toEqual([
			worlds(1, 3),
			{ ...worlds(4), extra: table(LCK).length ? byChampion : open },
		]);
		expect(destinations("LPL", table(LPL), MSI)).toEqual([
			worlds(1, 3),
			{ ...worlds(4), extra: bySecond },
		]);
	});

	it("leads where it always did in the leagues without one", () => {
		expect(destinations("LEC", table(LEC), MSI)).toEqual([worlds(1, 3)]);
	});

	it("has nothing at stake with the formats of an earlier career", () => {
		expect(destinations("LCK", table(LCK), undefined, earlierFormats)).toEqual([
			worlds(1, 4),
		]);
	});
});

it("puts the extra place on the row of the champion that finished below", () => {
	const [champion, ...rest] = LCK.slice(0, 6) as [string, ...string[]];
	expect(destinations("LCK", [...rest, champion], MSI)).toEqual([
		worlds(1, 3),
		{ ...worlds(6), extra: byChampion },
	]);
});
