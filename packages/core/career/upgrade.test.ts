import { careerFacts } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { SIM_VERSION } from "../version";
import { careerCore, GAME_VERSION } from "./career.fixtures";
import { upgradeCareer } from "./upgrade";

// Plan 13, P8 (#730): a career saved with other rules goes on with the rules
// of this build, and `career.upgraded` records the change after the old facts.

const forge = { team: "forge", content: "fictional", seed: 7 };

/** A career with a day played, saved as if by a build with rules `sim`. */
function savedWith(sim: number) {
	const game = careerCore();
	game.send("career.create", forge);
	const { day } = game.query("season.overview", {}) as { day: number };
	game.send("season.playDay", { day, maxSeries: 2 });
	const session = game.session();
	const career = session.state.career;
	if (!career) throw new Error("no career");
	return {
		...session,
		state: {
			...session.state,
			career: { ...career, versions: { ...career.versions, sim } },
		},
	};
}

describe("upgradeCareer (P8)", () => {
	it("takes the rules of this build and records it after the last fact", () => {
		const saved = savedWith(SIM_VERSION - 2);
		const upgraded = upgradeCareer(saved);
		if (!upgraded.ok) throw new Error(upgraded.error.code);

		const fact = {
			type: "career.upgraded",
			position: saved.position,
			fromSimVersion: SIM_VERSION - 2,
			simVersion: SIM_VERSION,
			gameVersion: GAME_VERSION,
		};
		expect(upgraded.facts).toEqual([fact]);
		expect(careerFacts.schema.safeParse(fact).success).toBe(true);
		expect(upgraded.session.position).toBe(saved.position + 1);
		expect(upgraded.session.state.career?.versions).toEqual({
			...saved.state.career?.versions,
			sim: SIM_VERSION,
		});
		// The rest of the career is the one saved.
		expect(upgraded.session.state.career?.season).toBe(
			saved.state.career?.season,
		);
		expect(upgraded.session.last).toMatchObject({
			expectedPosition: saved.position,
			facts: [fact],
		});
	});

	it("records each upgrade when there are two in a row", () => {
		const saved = savedWith(SIM_VERSION - 2);
		const first = upgradeCareer(saved, SIM_VERSION - 1);
		if (!first.ok) throw new Error(first.error.code);
		const second = upgradeCareer(first.session);
		if (!second.ok) throw new Error(second.error.code);

		expect(
			[...first.facts, ...second.facts].map(
				({ position, fromSimVersion, simVersion }) => ({
					position,
					fromSimVersion,
					simVersion,
				}),
			),
		).toEqual([
			{
				position: saved.position,
				fromSimVersion: SIM_VERSION - 2,
				simVersion: SIM_VERSION - 1,
			},
			{
				position: saved.position + 1,
				fromSimVersion: SIM_VERSION - 1,
				simVersion: SIM_VERSION,
			},
		]);
		expect(second.session.state.career?.versions.sim).toBe(SIM_VERSION);
	});

	it("leaves a career of these rules as it is", () => {
		const saved = savedWith(SIM_VERSION);
		expect(upgradeCareer(saved)).toEqual({
			ok: true,
			session: saved,
			facts: [],
		});
	});

	it("refuses a career of newer rules than this build's", () => {
		expect(upgradeCareer(savedWith(SIM_VERSION + 1))).toEqual({
			ok: false,
			error: { code: "career-too-new", params: {} },
		});
	});
});
