import { expect, it } from "vitest";
import type { Fact } from "../server/dispatcher";
import { careerCore, playToTheEnd } from "./career.fixtures";
import { managerTrajectory } from "./manager-history";
import { projectFacts } from "./projections";

// The trajectory of an AI manager (plan 52, V1) over a season that was played;
// the rules of its stretches are in `manager-history.test.ts`.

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
