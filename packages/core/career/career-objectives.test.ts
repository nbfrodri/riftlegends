import { careerFacts } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { seasonBody } from "../competition/exhibition";
import { packagedMatchContent } from "../content";
import { careerCore, type Fact, playToTheEnd } from "./career.fixtures";
import { boardObjectives } from "./objectives";

// Plan 14, O1, O3 and O5 inside the career: the board's objectives are facts of
// the career, set with the season and resolved in the block that decides them.

const fictional = seasonBody("fictional", { match: packagedMatchContent });

describe("the board in the career", () => {
	it("sets the objectives with the season, as the last fact of career.create (O1)", () => {
		const game = careerCore();
		const facts = game.send("career.create", {
			team: "nightjar",
			content: "fictional",
			seed: 3,
		});
		const set = facts.at(-1);
		const { objectives, leagueRank, leagueSize } = boardObjectives(
			fictional,
			"nightjar",
		);
		expect(set).toEqual({
			type: "career.objectivesSet",
			position: facts.length - 1,
			leagueRank,
			leagueSize,
			objectives,
		});
		expect(careerFacts.schema.safeParse(set).success).toBe(true);
	});

	it("resolves each objective once, in the block where its split ends (O3, O5)", () => {
		const game = careerCore();
		const blocks: Fact[][] = [
			game.send("career.create", {
				team: "forge",
				content: "fictional",
				seed: 5,
			}),
		];
		const recorded = {
			...game,
			send: (kind: string, payload: object) => {
				const facts = game.send(kind, payload);
				blocks.push(facts);
				return facts;
			},
		};
		playToTheEnd(recorded, "forge");

		const verdicts = blocks.flatMap((facts, block) =>
			facts
				.filter(({ type }) => type === "career.objectiveResolved")
				.map((fact) => ({ block, fact })),
		);
		expect(verdicts).toHaveLength(1);
		const [{ block, fact } = { block: -1, fact: undefined }] = verdicts;
		expect(careerFacts.schema.safeParse(fact).success).toBe(true);
		const facts = blocks[block] ?? [];
		const end = facts.find(
			({ type, stage }) =>
				type === "competition.stageFinished" && stage === "playoffs",
		);
		// The verdict follows the last stage's finish, in the same block.
		expect(end).toBeDefined();
		expect(fact && facts.indexOf(fact)).toBe(facts.length - 1);
		const rows = (end?.standings ?? []) as { team: string; rank: number }[];
		// Out of the playoffs, forge finished fifth or below.
		const placement = rows.find(({ team }) => team === "forge")?.rank;
		expect(fact).toMatchObject({
			objective: "rift-league",
			met: placement !== undefined && placement <= 2,
			...(placement !== undefined && { placement }),
		});
		if (placement === undefined)
			expect(fact?.placement).toBeGreaterThanOrEqual(5);
		// The season went on to its end after the verdict, met or not.
		expect(game.query("season.overview", {})).toMatchObject({ day: null });
	}, 60_000);
});
