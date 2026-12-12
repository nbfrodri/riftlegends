import { expect, it } from "vitest";
import { comebacks } from "./calibration/comebacks";
import { compositionTable } from "./composition/table";
import { edge } from "./contests/edge";
import { matchSetup } from "./fixtures/setup";
import { createMatch } from "./state";

/**
 * F13 plays two samples. With 450 seeds the comeback rates were a comeback
 * or two apart (#363), so it plays 1,800 (user, 10-12).
 */
const F13_SEEDS = 1800;
type Risk = ReturnType<
	typeof createMatch
>["context"]["blue"]["strategy"]["risk"];

function withRisk(blue: Risk, red: Risk) {
	const setup = matchSetup();
	return {
		...setup.match,
		teams: setup.match.teams.map((team) => ({
			...team,
			strategy: {
				...team.strategy,
				risk: team.id === setup.blue.team ? blue : red,
			},
		})),
	};
}

// Played once while the file is collected, so the test only reads them.
const safe = comebacks(withRisk("safe", "balanced"), F13_SEEDS, "blue");
const risky = comebacks(withRisk("risky", "balanced"), F13_SEEDS, "blue");

it("F13 · a risky team comes back and throws more often than the same safe team", () => {
	const rates = (sample: typeof safe) => ({
		comeback: sample.comebacks / sample.trailed,
		throw: sample.throws / sample.led,
	});
	console.info("F13", {
		safe,
		risky,
		rates: { safe: rates(safe), risky: rates(risky) },
	});
	expect(rates(risky).comeback).toBeGreaterThan(rates(safe).comeback);
	expect(rates(risky).throw).toBeGreaterThan(rates(safe).throw);
});

it("scales either team's edge symmetrically and explains the adjustment", () => {
	const initial = createMatch(matchSetup());
	const state = {
		...initial,
		minute: 20,
		blue: { ...initial.blue, paid: [600, 600, 600, 600, 600] },
	};
	const context = (risk: Risk) => ({
		...state.context,
		blue: {
			...state.context.blue,
			strategy: { ...state.context.blue.strategy, risk },
		},
		red: {
			...state.context.red,
			strategy: { ...state.context.red.strategy, risk: "balanced" as const },
		},
	});
	const result = (risk: Risk) =>
		edge({ ...state, context: context(risk) }, "fight");
	const safe = result("safe");
	const balanced = result("balanced");
	const risky = result("risky");
	expect(safe.blue).toBeGreaterThan(balanced.blue);
	expect(risky.blue).toBeLessThan(balanced.blue);
	const riskPoints = (result: ReturnType<typeof edge>) =>
		result.causes.find((cause) => cause.key === "risk")?.points ?? 0;
	expect(riskPoints(safe)).toBeGreaterThan(0);
	expect(riskPoints(risky)).toBeLessThan(0);
	const riskyContext = context("risky");
	const swapped = edge(
		{
			...state,
			blue: state.red,
			red: state.blue,
			context: {
				...riskyContext,
				blue: riskyContext.red,
				red: riskyContext.blue,
				// The compositions swap sides too (#351).
				composition: compositionTable({
					...matchSetup(),
					blue: matchSetup().red,
					red: matchSetup().blue,
				}),
			},
		},
		"fight",
	);
	expect(swapped.blue + risky.blue).toBe(10000);
	expect(riskPoints(swapped)).toBe(-riskPoints(risky));
});
