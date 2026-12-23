import { expect, it } from "vitest";
import { comebacks } from "./calibration/comebacks";
import { compositionTable } from "./composition/table";
import { edge } from "./contests/edge";
import { matchSetup } from "./fixtures/setup";
import { createMatch } from "./state";

/**
 * Seeds of each F13 sample (user, 10-12). Risk shrinks the edge of the match,
 * whoever takes it, so it shows on the game's favourite, here blue: it throws
 * more leads, which are the underdog's comebacks. On seeds the test does not
 * play (1,000,000 on) blue throws 28.8 against 16.0 %, and 1,230 seeds tell
 * them apart with 99.9 % power. The favourite's own comebacks move 2.6 points
 * and would need some 90,000 (22-12).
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

it("F13 · with a risky style the favourite throws more leads, which the underdog comes back from", () => {
	console.info("F13", { safe, risky });
	expect(risky.throws / risky.led).toBeGreaterThan(safe.throws / safe.led);
});

it.each(["safe", "risky"] as const)(
	"F13 · a %s underdog plays the same games as a favourite with that style: its comebacks are the favourite's throws",
	(risk) => {
		const seeds = 60;
		const own = comebacks(withRisk("balanced", risk), seeds, "red");
		const rival = comebacks(withRisk(risk, "balanced"), seeds, "blue");
		expect(own.trailed).toBeGreaterThan(0);
		expect([own.trailed, own.comebacks]).toEqual([rival.led, rival.throws]);
	},
);

it("scales either team's edge symmetrically and explains the adjustment", () => {
	const initial = createMatch(matchSetup());
	const state = {
		...initial,
		minute: 20,
		blue: { ...initial.blue, paid: [600, 600, 600, 600, 600] },
		red: { ...initial.red, paid: [500, 500, 500, 500, 500] },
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
