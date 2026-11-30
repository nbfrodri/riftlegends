import { competitionViews } from "@rift-legends/contracts";
import { describe, expect, test } from "vitest";
import type { RunningSeason } from "./handlers";
import { pickRecordsOf } from "./pick-records";
import type { SeriesRecord } from "./season-records";

type Line = readonly [team: string, player: string, champion: string];

/** A played series whose games only carry what the records read. */
function record(
	id: string,
	competition: string,
	stage: string,
	games: readonly { winner: string; lines: readonly Line[] }[],
): SeriesRecord {
	return {
		id,
		competition,
		stage,
		games: games.map(({ winner, lines }) => ({
			winner,
			duration: 1800,
			lines: lines.map(([team, player, champion]) => ({
				team,
				player,
				champion,
				kills: 0,
				deaths: 0,
				assists: 0,
			})),
		})),
	} as unknown as SeriesRecord;
}

const stage = (id: string, split?: string) => ({
	id,
	name: { stage: id, ...(split && { split }) },
});

const formats = [
	{
		id: "lck",
		stages: [
			stage("cup", "winter"),
			stage("cup-playoffs", "winter"),
			stage("rounds-1-2", "spring"),
		],
	},
	{ id: "msi", stages: [stage("playin"), stage("bracket")] },
	{ id: "custom", stages: [{ id: "league" }] },
] as unknown as RunningSeason["formats"];

const records = [
	// Winter split of LCK: two series, three games with Ahri.
	record("lck-1", "lck", "cup", [
		{
			winner: "t1",
			lines: [
				["t1", "faker", "ahri"],
				["gen", "chovy", "azir"],
			],
		},
		{
			winner: "gen",
			lines: [
				["t1", "faker", "ahri"],
				["gen", "chovy", "orianna"],
			],
		},
	]),
	record("lck-2", "lck", "cup-playoffs", [
		{
			winner: "gen",
			lines: [
				["hle", "zeka", "azir"],
				["gen", "chovy", "ahri"],
			],
		},
	]),
	// Another split and another competition: never counted for the winter split.
	record("lck-3", "lck", "rounds-1-2", [
		{ winner: "t1", lines: [["t1", "faker", "ahri"]] },
	]),
	record("msi-1", "msi", "playin", [
		{ winner: "blg", lines: [["blg", "knight", "ahri"]] },
	]),
	record("msi-2", "msi", "bracket", [
		{ winner: "t1", lines: [["t1", "faker", "ahri"]] },
	]),
];

const season = {
	formats,
	records: new Map(records.map((series) => [series.id, series])),
} as unknown as RunningSeason;

describe("#763: champion and player records in the current competition", () => {
	test("counts the games of the champion and of each player with it, split by split", () => {
		const view = pickRecordsOf(season, {
			series: "lck-next",
			competition: "lck",
			stage: "cup-playoffs",
		});
		expect(competitionViews.pickRecords.parse(view)).toEqual(view);
		expect(view).toEqual({
			champions: [
				{ champion: "ahri", won: 2, lost: 1 },
				{ champion: "azir", won: 0, lost: 2 },
				{ champion: "orianna", won: 1, lost: 0 },
			],
			players: [
				{ player: "chovy", champion: "ahri", won: 1, lost: 0 },
				{ player: "chovy", champion: "azir", won: 0, lost: 1 },
				{ player: "chovy", champion: "orianna", won: 1, lost: 0 },
				{ player: "faker", champion: "ahri", won: 1, lost: 1 },
				{ player: "zeka", champion: "azir", won: 0, lost: 1 },
			],
		});
	});

	test("an international counts all its stages and nothing of the leagues", () => {
		expect(
			pickRecordsOf(season, {
				series: "msi-next",
				competition: "msi",
				stage: "bracket",
			}),
		).toEqual({
			champions: [{ champion: "ahri", won: 2, lost: 0 }],
			players: [
				{ player: "faker", champion: "ahri", won: 1, lost: 0 },
				{ player: "knight", champion: "ahri", won: 1, lost: 0 },
			],
		});
	});

	test("the series itself and a competition with nothing played give nothing", () => {
		expect(
			pickRecordsOf(season, {
				series: "msi-1",
				competition: "msi",
				stage: "playin",
			}).champions,
		).toEqual([{ champion: "ahri", won: 1, lost: 0 }]);
		expect(
			pickRecordsOf(season, {
				series: "custom-1",
				competition: "custom",
				stage: "league",
			}),
		).toEqual({ champions: [], players: [] });
	});
});
