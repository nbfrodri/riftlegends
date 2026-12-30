import { encodeFact } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { core } from "../competition/season-human.fixtures";
import { loadRealCareerContent } from "../content";
import { careerCore, type Fact, playToTheEnd } from "./career.fixtures";

// Plan 13, C3: the season's commands work the same inside the career as in the
// exhibition season, played to its end with the fictional league.

/** A fact's bytes without its position, which the career's first fact shifts. */
const bytes = (facts: readonly Fact[]) =>
	facts.map(({ position: _, ...fact }) => encodeFact(fact));

describe("the season inside the career (C3)", () => {
	it("emits the exhibition season's facts byte for byte with the same seed", () => {
		const exhibition = core();
		const body = exhibition.query("season.exhibition", {
			content: "fictional",
		});
		const season = [
			...exhibition.send("season.create", {
				...body,
				seed: 11,
				humanTeam: "forge",
			}),
			...playToTheEnd({ ...exhibition, season: exhibition.state }, "forge"),
		];

		const career = careerCore();
		const [created, ...rest] = career.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 11,
		});
		// The board's facts are the career's own (plan 14, O5; plan 30, H2):
		// nothing else changes.
		const inCareer = [...rest, ...playToTheEnd(career, "forge")].filter(
			({ type }) => !/^(career|finance)\./.test(type),
		);

		expect(created?.type).toBe("career.created");
		// The user's series were drafted, not only simulated: since #726 only
		// they keep their `match.event` facts.
		const types = new Set(season.map(({ type }) => type));
		expect(types).toContain("match.event");
		expect(types).toContain("competition.seriesRecorded");
		expect(bytes(inCareer)).toEqual(bytes(season));
	}, 60_000);

	it("starts a career with the real content and its formats", () => {
		const career = careerCore();
		const [created] = career.send("career.create", { team: "T1", seed: 9 });
		expect(created).toMatchObject({
			type: "career.created",
			content: "real",
			contentVersion: loadRealCareerContent().version,
		});
		const overview = career.query("season.overview", {}) as {
			competitions: unknown[];
		};
		expect(overview.competitions).toHaveLength(9);
		expect(career.loads).toEqual({ fictional: 0, real: 1 });
	}, 60_000);
});
