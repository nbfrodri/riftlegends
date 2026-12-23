import type { MatchEvent, Role } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { playsOf } from "./special-plays";

// K24 (#540): the unassisted kills as the pros count them.

const roles = new Map<string, Role>([
	["b-top", "top"],
	["b-jungle", "jungle"],
	["b-mid", "mid"],
	["r-top", "top"],
	["r-bot", "bot"],
]);
const kill = (killer: string, victim: string, assists: string[] = []) => ({
	killer,
	victim,
	assists,
});
const event = (kind: MatchEvent["kind"], kills: ReturnType<typeof kill>[]) =>
	({ kind, minute: 4, second: 0, kills }) as unknown as MatchEvent;

it("counts every kill of a top or a mid with no assistant, in a lane or not", () => {
	const { unassisted } = playsOf(
		[
			event("lane", [kill("b-top", "r-top")]),
			event("fight", [
				kill("b-mid", "r-bot"),
				kill("b-mid", "r-top", ["b-jungle"]),
				kill("b-jungle", "r-bot"),
			]),
		],
		roles,
	);
	expect(unassisted).toBe(2);
});
