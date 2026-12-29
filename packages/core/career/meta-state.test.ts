import {
	type AiContent,
	type ContentSet,
	checkSavedCareer,
	ROLES,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { metaTiers } from "../meta/power";
import { SIM_VERSION } from "../version";
import type { CareerState } from "./career";
import { careerCore, noPackagedContent, reread } from "./career.fixtures";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";
import { upgradeCareer } from "./upgrade";

// Plan 18, M1, M2 and the migration of M29 (#993): a career is in patch 0,
// whose tiers are its content copy's. Patch 0 is worked out of that copy, so
// it is not saved and a career saved before the plan opens in it.

function created(content: ContentSet, team: string) {
	const game = careerCore();
	game.send("career.create", { team, content, seed: 7 });
	return game.session();
}

const careerOf = ({ career }: CareerState) => {
	if (!career) throw new Error("no career");
	return career;
};

function expectContentTiers(state: CareerState) {
	const { meta, content } = careerOf(state);
	const { champions } = content.content;
	const tiers = metaTiers(meta, champions);
	expect(meta.patch).toBe(0);
	for (const { id, positions } of champions)
		for (const role of ROLES)
			expect(tiers[role].get(id)).toBe(
				positions.find((position) => position.role === role)?.tier,
			);
}

describe("the meta of a career (plan 18)", () => {
	it.each([
		["fictional", "forge"],
		["real", "T1"],
	] as const)(
		"starts at patch 0 with the tiers of the %s content",
		(set, team) => {
			expectContentTiers(created(set, team).state);
		},
	);

	it("reopens in the same patch, which the file does not hold", () => {
		const { state } = created("fictional", "forge");
		expect(careerOf(reread(state)).meta).toEqual(careerOf(state).meta);
		expect(JSON.parse(saveCareer(state).state)).not.toHaveProperty("meta");
	});

	it("opens a career saved before the power at patch 0, upgraded to these rules", () => {
		const session = created("real", "T1");
		const copy = JSON.parse(careerContent(session.state)) as {
			content: AiContent;
		};
		for (const { positions } of copy.content.champions)
			for (const position of positions) delete position.power;
		const saved = JSON.parse(saveCareer(session.state).state);
		saved.versions.sim = SIM_VERSION - 1;
		const checked = checkSavedCareer(
			parseCareer({
				content: JSON.stringify(copy),
				state: JSON.stringify(saved),
				series: [],
			}),
		);
		if (!checked) throw new Error("The old career is not accepted");

		const upgraded = upgradeCareer({
			...session,
			state: readCareer(noPackagedContent, checked, undefined),
		});
		if (!upgraded.ok) throw new Error(upgraded.error.code);
		expect(upgraded.facts).toMatchObject([{ type: "career.upgraded" }]);
		expectContentTiers(upgraded.session.state);
	});
});
