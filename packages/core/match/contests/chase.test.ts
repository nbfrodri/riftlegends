import { ROLES } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { CONTEST_IDS } from "../../rng/scopes";
import { matchSetup } from "../fixtures/setup";
import { createMatch } from "../state";
import { killsOver } from "./chase";

it("the kills of two plays at the same second have seconds of their own (#2073)", () => {
	const state = { ...createMatch(matchSetup()), minute: 31 };
	const up = { blue: ROLES, red: ROLES };
	const times = (contest: number) =>
		Array.from({ length: 50 }, (_, seed) =>
			killsOver(
				{ ...state, context: { ...state.context, seed } },
				"blue",
				3,
				20,
				up,
				contest,
			).kills.map(({ fightSecond }) => fightSecond),
		);
	const chase = times(CONTEST_IDS.hunt);
	expect(times(CONTEST_IDS.hunt)).toEqual(chase);
	expect(times(CONTEST_IDS.nexusDefence)).not.toEqual(chase);
	expect(times(CONTEST_IDS.fight)).not.toEqual(chase);
});
