import type { AiManager } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import type { Fact } from "../server/dispatcher";
import { careerCore, playToTheEnd } from "./career.fixtures";
import { managerTrajectory } from "./manager-history";
import { projectFacts } from "./projections";

// Plan 52, V1 (#1762): the trajectory of an AI manager, told by the same
// stretches as the user's, from who held each club and how the clubs did.

let position = 0;
const fact = (type: string, body: object = {}): Fact => ({
	type,
	position: position++,
	...body,
});

const created = () => fact("career.created", { team: "forge" });
const season = (year: number) =>
	fact("season.created", {
		year,
		humanTeam: "forge",
		competitions: [
			{ id: "lck", stages: [{ id: "split" }, { id: "playoffs" }] },
		],
	});
const played = (day: number) =>
	fact("competition.seriesRecorded", {
		day,
		teams: ["forge", "ember"],
		score: [2, 0],
	});
const finished = (stage: string, teams: string[]) =>
	fact("competition.stageFinished", {
		competition: "lck",
		stage,
		standings: teams.map((team, index) => ({
			team,
			rank: index + 1,
			seriesWins: 1,
			seriesLosses: 1,
		})),
	});
const hired = (team: string, manager = "manager-1") =>
	fact("career.managerHired", { team, manager });
const left = (team: string, reason: string, manager = "manager-1") =>
	fact("career.managerLeft", { team, manager, reason });

const manager = (over: Partial<AiManager> = {}): AiManager => ({
	id: "manager-1",
	nick: "Vexel",
	profile: "steady",
	team: "ember",
	since: 2026,
	start: { level: 5000, placement: 2, teams: 4 },
	records: [],
	...over,
});

const of = (
	who: AiManager,
	facts: Fact[],
	others: readonly AiManager[] = [],
) => {
	const { rows } = projectFacts(null, facts);
	return managerTrajectory(who, [who, ...others], rows).stints;
};

describe("the trajectory of an AI manager (V1)", () => {
	it("gives a stretch per season to one that never moved, without objectives", () => {
		const stints = of(manager(), [
			created(),
			season(2026),
			played(3),
			finished("split", ["ember", "forge"]),
			finished("playoffs", ["ember", "forge"]),
			season(2027),
		]);
		expect(stints).toEqual([
			{
				year: 2026,
				team: "ember",
				from: 0,
				to: null,
				results: [
					{ competition: "lck", stage: "split", rank: 1 },
					{ competition: "lck", stage: "playoffs", rank: 1 },
				],
				objectives: null,
				trophies: ["lck"],
				sacked: null,
			},
			{
				year: 2027,
				team: "ember",
				from: 0,
				to: null,
				results: [],
				objectives: null,
				trophies: [],
				sacked: null,
			},
		]);
	});

	it("ends at its sacking: what the club does later is not its own", () => {
		const stints = of(manager({ team: null }), [
			created(),
			season(2026),
			played(10),
			finished("split", ["forge", "ember"]),
			left("ember", "sacked"),
			finished("playoffs", ["ember", "forge"]),
			season(2027),
		]);
		expect(stints).toHaveLength(1);
		expect(stints[0]).toMatchObject({
			team: "ember",
			to: 10,
			results: [{ stage: "split", rank: 2 }],
			trophies: [],
			sacked: { reason: "sacked" },
		});
	});

	it("leaves without a sacking when the user takes its club, and goes on at the next", () => {
		const stints = of(manager({ team: "forge", since: 2026 }), [
			created(),
			season(2026),
			played(10),
			left("ember", "replaced"),
			hired("forge"),
			finished("playoffs", ["forge", "ember"]),
		]);
		expect(stints).toMatchObject([
			{ team: "ember", from: 0, to: 10, sacked: null, results: [] },
			{
				team: "forge",
				from: 10,
				to: null,
				trophies: ["lck"],
				results: [{ stage: "playoffs", rank: 1 }],
			},
		]);
	});

	it("skips the seasons without a club", () => {
		const stints = of(manager({ team: "forge", since: 2028 }), [
			created(),
			season(2026),
			played(10),
			left("ember", "replaced"),
			season(2027),
			season(2028),
			hired("forge"),
		]);
		expect(stints.map(({ year, team }) => [year, team])).toEqual([
			[2026, "ember"],
			[2028, "forge"],
		]);
	});

	it("starts at its hiring for one the career made later", () => {
		const id = "manager-202601";
		const stints = of(manager({ id }), [
			created(),
			season(2026),
			played(20),
			left("ember", "sacked", "manager-9"),
			hired("ember", id),
		]);
		expect(stints).toMatchObject([{ team: "ember", from: 20, to: null }]);
	});

	// Saved before #1758: its managers date from the season it was opened in.
	it("never tells of seasons from before the career had managers", () => {
		const facts = [
			created(),
			season(2026),
			season(2027),
			played(10),
			left("ember", "replaced"),
			hired("forge"),
			season(2028),
		];
		const years = (who: AiManager, others: AiManager[] = []) =>
			of(who, facts, others).map(({ year, team }) => [year, team]);
		expect(years(manager({ id: "manager-2", since: 2027 }))).toEqual([
			[2027, "ember"],
			[2028, "ember"],
		]);
		expect(
			years(manager({ team: "forge", since: 2027 }), [
				manager({ id: "manager-2", team: "shoal", since: 2027 }),
			]),
		).toEqual([
			[2027, "ember"],
			[2027, "forge"],
			[2028, "forge"],
		]);
	});

	it("keeps the first seasons once everyone has moved since", () => {
		const facts = [
			created(),
			season(2026),
			left("shoal", "sacked", "manager-2"),
			season(2027),
			season(2028),
			left("ember", "replaced"),
			hired("forge"),
		];
		const all = [manager({ id: "manager-2", team: null, since: 2028 })];
		expect(
			of(manager({ team: "forge", since: 2028 }), facts, all).map(
				({ year, team }) => [year, team],
			),
		).toEqual([
			[2026, "ember"],
			[2027, "ember"],
			[2028, "ember"],
			[2028, "forge"],
		]);
	});

	it("is empty for one of an older save nobody knows the club of", () => {
		expect(
			of(manager({ team: null }), [created(), season(2026), played(1)]),
		).toEqual([]);
	});

	it("tells the season of a played career, the same folded in two", () => {
		const core = careerCore();
		const facts = [
			...core.send("career.create", {
				team: "forge",
				content: "fictional",
				seed: 7,
			}),
			...playToTheEnd(core, "forge"),
		] as Fact[];
		const managers = core.session().state.career?.managers ?? [];
		const [who] = managers;
		if (!who) throw new Error("no managers");
		const whole = projectFacts(null, facts);
		const half = facts.length >> 1;
		const first = projectFacts(null, facts.slice(0, half));
		const second = projectFacts(first.context, facts.slice(half));
		expect([...first.rows.managers, ...second.rows.managers]).toEqual(
			whole.rows.managers,
		);
		const { stints } = managerTrajectory(who, managers, whole.rows);
		expect(stints).toHaveLength(1);
		expect(stints[0]).toMatchObject({ team: who.team, objectives: null });
		expect(stints[0]?.results.length).toBeGreaterThan(0);
	}, 60_000);
});
