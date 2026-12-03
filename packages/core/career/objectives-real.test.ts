import { describe, expect, it } from "vitest";
import { careerCore, type Fact } from "./career.fixtures";

// Plan 14, O3 and O4 with the real formats (slow group): a career whose coach
// plays every series of the year gets one verdict per objective, each in the
// block that decides it.

/** Plays the career's year, the user's series as AI series; one entry per block. */
function delegateTheYear(team: string, seed: number) {
	const game = careerCore();
	const blocks: Fact[][] = [game.send("career.create", { team, seed })];
	for (;;) {
		const pending = game.season()?.season?.pending;
		if (pending) {
			blocks.push(game.send("season.simulateSeries", { series: pending }));
			continue;
		}
		const { day } = game.query("season.overview", {}) as { day: number | null };
		if (day === null) return blocks;
		blocks.push(game.send("season.playDay", { day }));
	}
}

describe("the board with the real formats", () => {
	it("resolves each LCK split when its last stage ends, and Worlds by its places", () => {
		const blocks = delegateTheYear("Hanwha Life Esports", 21);
		const [set] =
			blocks[0]?.filter(({ type }) => type === "career.objectivesSet") ?? [];
		const objectives = (set?.objectives ?? []) as { id: string }[];
		const verdicts = blocks.flatMap((facts, block) =>
			facts
				.filter(({ type }) => type === "career.objectiveResolved")
				.map((fact) => ({ block, ...fact, objective: fact.objective })),
		);
		expect(verdicts.map(({ objective }) => objective)).toEqual(
			objectives.map(({ id }) => id),
		);
		const finished = (stage: string) =>
			blocks.findIndex((facts) =>
				facts.some(
					(fact) =>
						fact.type === "competition.stageFinished" &&
						fact.competition === "LCK" &&
						fact.stage === stage,
				),
			);
		const at = (id: string) =>
			verdicts.find(({ objective }) => objective === id);
		expect(at("LCK/winter")?.block).toBe(finished("cup-playoffs"));
		expect(at("LCK/spring")?.block).toBe(finished("road-to-msi"));
		expect(at("LCK/summer")?.block).toBe(finished("season-playoffs"));

		const worlds = blocks.findIndex((facts) =>
			facts.some(
				(fact) =>
					fact.type === "competition.qualified" &&
					fact.to === "worlds" &&
					fact.team === "Hanwha Life Esports",
			),
		);
		// LCK's four Worlds places all come from its season playoffs.
		expect(at("qualify")).toMatchObject({
			block: finished("season-playoffs"),
			met: worlds >= 0,
			qualified: worlds >= 0 ? "worlds" : null,
		});
	}, 180_000);
});
