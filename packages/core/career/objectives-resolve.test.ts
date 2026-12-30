import { describe, expect, it } from "vitest";
import type { RunningSeason } from "../competition/handlers";
import {
	accepted,
	client,
	type Fact,
	season,
	teams,
	window,
} from "../competition/season.fixtures";
import { stageKey } from "../competition/stage-model";
import { boardObjectives, resolveObjectives } from "./objectives";

// Plan 14, O3 to O5: each objective is resolved once, in the block of facts
// that decides it, and the verdict changes nothing else.

type Body = Parameters<typeof boardObjectives>[0] & { seed: number };

interface Verdict {
	readonly team: string;
	readonly block: number;
	readonly objective: string;
	readonly met: boolean;
	readonly placement?: number;
	readonly qualified?: string | null;
}

/**
 * Plays `body` AI against AI to its end. After each command it resolves the
 * objectives of every team, as the career does for its own after each of its
 * commands, and keeps the verdicts with the block they came in.
 */
function play(
	body: Body,
	objectivesOf = (team: string) => boardObjectives(body, team).objectives,
	/** The teams whose objectives it resolves: by default, every team. */
	tracked = body.teams.map(({ id }) => id),
) {
	const core = client();
	const blocks: Fact[][] = [
		accepted(core.send("season.create", body)).facts as Fact[],
	];
	const objectives = new Map(tracked.map((team) => [team, objectivesOf(team)]));
	const resolved = new Map(tracked.map((team) => [team, [] as string[]]));
	const verdicts: Verdict[] = [];
	const resolve = () => {
		const running = core.state().season as RunningSeason;
		for (const team of tracked) {
			const done = resolved.get(team) ?? [];
			for (const verdict of resolveObjectives(
				running,
				team,
				objectives.get(team) ?? [],
				done,
			)) {
				done.push(verdict.objective);
				verdicts.push({ team, block: blocks.length - 1, ...verdict });
			}
		}
	};
	resolve();
	for (;;) {
		const overview = core.query("season.overview", {});
		const day =
			"view" in overview && (overview.view as { day: number | null }).day;
		if (day === null || day === false) break;
		blocks.push(accepted(core.send("season.playDay", { day })).facts as Fact[]);
		resolve();
	}
	return { blocks, verdicts, objectives, season: () => core.state().season };
}

/** The index of the block that holds the first fact matching `fields`. */
const blockOf = (blocks: Fact[][], fields: Record<string, unknown>) =>
	blocks.findIndex((facts) =>
		facts.some((fact) =>
			Object.entries(fields).every(([key, value]) => fact[key] === value),
		),
	);

/** The table of a `competition.stageFinished` fact. */
const standingsOf = (fact: Fact | undefined) =>
	(fact?.standings ?? []) as { team: string; rank: number }[];

const ids = teams.map(({ id }) => id);
const stage = (id: string, extra: object) => ({ id, window, ...extra });

/** Two teams whose only tiebreak is a tiebreaker series, and a place at Worlds. */
const tiebreak: Body = {
	...season,
	teams: teams.slice(0, 3),
	competitions: [
		{
			...season.competitions[0],
			tiebreak: ["tiebreakerSeries"],
			stages: [
				stage("split", {
					entrants: { kind: "fixed", teams: ids.slice(0, 2) },
					play: { type: "roundRobin", size: 2, rounds: 1, bestOf: 1 },
				}),
			],
			slots: [
				{
					to: "worlds",
					rule: "standing",
					stage: "split",
					count: 1,
					cascade: "next",
				},
			],
		},
		{
			id: "worlds",
			kind: "international",
			verified: false,
			tiebreak: [],
			stages: [
				{
					id: "final",
					window: { ...window, startWeek: 2 },
					entrants: [
						{ kind: "qualified", competition: "worlds" },
						{ kind: "fixed", teams: ["breakwater"] },
					],
					play: { type: "singleElim", size: 2, bestOf: [1] },
				},
			],
		},
	],
} as unknown as Body;

describe("a placement is resolved when its split really ends (O3)", () => {
	it("waits for the tiebreaker series and resolves in its block", () => {
		const { blocks, verdicts } = play(tiebreak, undefined, ids.slice(0, 2));
		const tie = blockOf(blocks, {
			type: "competition.seriesRecorded",
			tiebreaker: true,
		});
		expect(tie).toBeGreaterThan(0);
		expect(blockOf(blocks, { type: "competition.stageFinished" })).toBe(tie);
		const forge = verdicts.filter(
			({ team, objective }) => team === "forge" && objective === "league",
		);
		expect(forge).toHaveLength(1);
		expect(forge[0]?.block).toBe(tie);
		const finished = blocks[tie]?.find(
			({ type }) => type === "competition.stageFinished",
		);
		const rank = standingsOf(finished).find(
			({ team }) => team === "forge",
		)?.rank;
		// Two teams: both reach the final the board asked for.
		expect(forge[0]).toMatchObject({ met: true, placement: rank });
	});

	it("resolves every objective of every team once", () => {
		const { verdicts, objectives } = play(tiebreak, undefined, ids.slice(0, 2));
		for (const [team, own] of objectives)
			expect(
				verdicts
					.filter((verdict) => verdict.team === team)
					.map(({ objective }) => objective)
					.sort(),
			).toEqual(own.map(({ id }) => id).sort());
	});
});

describe("qualification is resolved when the international's teams are known (O4)", () => {
	it("says who went and who did not, in the block of the slot", () => {
		// Both boards ask for Worlds, where only one fits.
		const { blocks, verdicts } = play(
			tiebreak,
			() => [{ id: "qualify", kind: "qualify", to: ["worlds"] }],
			ids.slice(0, 2),
		);
		const slot = blockOf(blocks, { type: "competition.qualified" });
		const team = blocks[slot]?.find(
			({ type }) => type === "competition.qualified",
		)?.team;
		const qualify = verdicts.filter(({ objective }) => objective === "qualify");
		expect(qualify.map(({ team }) => team).sort()).toEqual(["forge", "shoal"]);
		for (const verdict of qualify)
			expect(verdict).toMatchObject({
				block: slot,
				met: verdict.team === team,
				qualified: verdict.team === team ? "worlds" : null,
			});
	});

	it("counts a place won through a play-in", () => {
		const four = ids.slice(0, 4);
		const body = {
			...season,
			teams: teams.slice(0, 4),
			competitions: [
				{
					...season.competitions[0],
					tiebreak: ["seriesWins", "gameDiff", "draw"],
					stages: [
						stage("regular", {
							entrants: { kind: "fixed", teams: four },
							play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 1 },
						}),
						stage("playin", {
							window: { ...window, startWeek: 2 },
							entrants: { kind: "standing", stage: "regular", from: 2, to: 3 },
							play: { type: "singleElim", size: 2, bestOf: [1] },
						}),
						stage("final", {
							window: { ...window, startWeek: 4 },
							entrants: [
								{ kind: "standing", stage: "regular", from: 1, to: 1 },
								{
									kind: "bracket",
									stage: "playin",
									match: "U1-1",
									result: "winner",
								},
							],
							play: { type: "singleElim", size: 2, bestOf: [1] },
						}),
					],
					slots: [
						{
							to: "msi",
							rule: "standing",
							stage: "final",
							count: 2,
							cascade: "next",
						},
					],
				},
				{
					id: "msi",
					kind: "international",
					verified: false,
					tiebreak: [],
					stages: [
						{
							id: "main",
							window: { ...window, startWeek: 6 },
							entrants: [{ kind: "qualified", competition: "msi" }],
							play: { type: "singleElim", size: 2, bestOf: [1] },
						},
					],
				},
			],
		} as unknown as Body;
		// Every team is asked for MSI, so the play-in winner is too.
		const {
			blocks,
			verdicts,
			season: after,
		} = play(body, () => [{ id: "qualify", kind: "qualify", to: ["msi"] }]);
		const playin = after()?.stages.get(
			stageKey({ competition: "league", stage: "playin" }),
		);
		const winner = playin?.bracket?.champion;
		const regular = blocks
			.flat()
			.find(
				(fact) =>
					fact.type === "competition.stageFinished" && fact.stage === "regular",
			);
		const first = standingsOf(regular).find(({ rank }) => rank === 1)?.team;
		expect(winner).toBeTruthy();
		expect(winner).not.toBe(first);
		const slot = blockOf(blocks, {
			type: "competition.qualified",
			team: winner,
		});
		expect(verdicts.find(({ team }) => team === winner)).toMatchObject({
			block: slot,
			met: true,
			qualified: "msi",
		});
		// The two teams that did not reach the final stay at home.
		expect(verdicts.filter(({ met }) => !met)).toHaveLength(2);
	});

	it("is met by MSI even when Worlds is still to come", () => {
		const running = play(
			tiebreak,
			undefined,
			ids.slice(0, 2),
		).season() as RunningSeason;
		const objectives = [
			{ id: "qualify", kind: "qualify" as const, to: ["msi", "worlds"] },
		];
		const qualifications = new Map([
			[
				JSON.stringify(["msi", "league", 1]),
				{
					type: "competition.qualified",
					from: "league",
					to: "msi",
					team: "forge",
					rule: "standing",
					via: "cascade",
				},
			],
		]);
		expect(
			resolveObjectives(
				{ ...running, qualifications },
				"forge",
				objectives,
				[],
			),
		).toEqual([{ objective: "qualify", met: true, qualified: "msi" }]);
	});
});

describe("a verdict changes nothing else (O5)", () => {
	it("leaves resolved objectives alone and the season unchanged", () => {
		const { objectives, season: after } = play(
			tiebreak,
			undefined,
			ids.slice(0, 2),
		);
		const running = after() as RunningSeason;
		const own = objectives.get("forge") ?? [];
		const before = JSON.stringify([...running.stages]);
		expect(
			resolveObjectives(
				running,
				"forge",
				own,
				own.map(({ id }) => id),
			),
		).toEqual([]);
		expect(JSON.stringify([...running.stages])).toBe(before);
	});
});
