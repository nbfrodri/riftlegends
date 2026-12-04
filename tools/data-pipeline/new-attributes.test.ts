import { expect, test } from "vitest";
import { attributeProfiles, bandFloor, bandSpan } from "./attributes.ts";
import { leagueOffset } from "./league-strength.ts";
import {
	game,
	line,
	profile,
	snapshot,
} from "./player-team-content.fixtures.ts";
import { buildPlayerTeamContent } from "./player-team-content.ts";

// N19 of plan 34: the five new attributes are estimated from their formulas.
const NEW = [
	"lanePressure",
	"matchupKnowledge",
	"skirmishing",
	"workEthic",
	"teamwork",
] as const;

/** Starter plays and wins 24 games; Brief plays one and loses it; Reserve never plays. */
const season = () =>
	Array.from({ length: 24 }, (_, i) =>
		game(i, [
			line("Starter", { cs: 340, kills: 7, gold: 14000 }),
			...(i === 0
				? [line("Brief", { team: "Beta", cs: 180, kills: 1, gold: 9000 })]
				: []),
		]),
	);

test("the five are estimated and marked for every player", () => {
	const source = snapshot(season());
	for (const id of ["Starter", "Brief", "Reserve"]) {
		const { attributes, estimated } = profile(source, id);
		for (const key of NEW) {
			expect(attributes[key], `${id} ${key}`).toBeTypeOf("number");
			expect(estimated, `${id} ${key}`).toContain(key);
		}
	}
});

test("without games they are the average of the role and league", () => {
	const center = Math.round(bandFloor + bandSpan / 2 + (leagueOffset.LCK ?? 0));
	const reserve = profile(snapshot(season()), "Reserve");
	for (const key of NEW) expect(reserve.attributes[key], key).toBe(center);
	// A small sample stays close to that average.
	const brief = profile(snapshot(season()), "Brief");
	for (const key of NEW)
		expect(Math.abs(brief.attributes[key] - center), key).toBeLessThanOrEqual(
			3,
		);
});

test("games and wins raise them, inside the band plus the league points", () => {
	const source = snapshot(season());
	const starter = profile(source, "Starter").attributes;
	const reserve = profile(source, "Reserve").attributes;
	for (const key of ["matchupKnowledge", "skirmishing", "teamwork"] as const)
		expect(starter[key], key).toBeGreaterThan(reserve[key]);
	expect(starter.lanePressure).toBeGreaterThan(reserve.lanePressure);
	const offset = leagueOffset.LCK ?? 0;
	// Results move a measured attribute by up to 6 points more (resultPoints).
	for (const key of NEW) {
		expect(starter[key], key).toBeGreaterThanOrEqual(bandFloor + offset - 6);
		expect(starter[key], key).toBeLessThanOrEqual(
			bandFloor + bandSpan + offset + 6,
		);
	}
});

test("a long career adds to matchup knowledge and teamwork only", () => {
	const ratings = attributeProfiles(snapshot(season()));
	const rookie = ratings("Starter", "bot", 0).attributes;
	const veteran = ratings("Starter", "bot", 1).attributes;
	expect(veteran.matchupKnowledge).toBe(rookie.matchupKnowledge + 6);
	expect(veteran.teamwork).toBe(rookie.teamwork + 4);
	for (const key of ["lanePressure", "skirmishing", "workEthic"] as const)
		expect(veteran[key], key).toBe(rookie[key]);
});

// N20 of plan 34: lane pressure measured from the timelines (#903).
const measured = (bp: number, league = "LCK") =>
	buildPlayerTeamContent(
		[snapshot(season(), league)],
		undefined,
		undefined,
		undefined,
		undefined,
		[{ league: "LCK", role: "bot", player: "Starter", games: 24, bp }],
	).players.find((player) => player.id === "Starter");

test("measured lane pressure replaces the estimate: its percentile in the band", () => {
	const high = measured(9000);
	const low = measured(1000);
	expect(high?.estimated).not.toContain("lanePressure");
	// 0.9 and 0.1 of the band: 26.4 points apart, give or take the rounding.
	const gap =
		(high?.attributes.lanePressure ?? 0) - (low?.attributes.lanePressure ?? 0);
	expect(gap).toBeGreaterThanOrEqual(26);
	expect(gap).toBeLessThanOrEqual(27);
	// Players without timeline games keep the estimate.
	expect(
		buildPlayerTeamContent(
			[snapshot(season())],
			undefined,
			undefined,
			undefined,
			undefined,
			[],
		).players.find((player) => player.id === "Starter")?.estimated,
	).toContain("lanePressure");
});

test("LPL has no timelines: its lane pressure stays estimated", () => {
	const lpl = measured(9000, "LPL");
	expect(lpl?.estimated).toContain("lanePressure");
	expect(lpl?.attributes.lanePressure).toBe(
		profile(snapshot(season(), "LPL"), "Starter").attributes.lanePressure,
	);
});
