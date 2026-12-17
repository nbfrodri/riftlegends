// The v15 migration of a career's content copy (plan 29, M1, #1438): the staff
// of its teams. Frozen like the migration: the staff of this build's real
// content (`staff-v15.json`, as the pipeline of #1437 estimated it from
// Leaguepedia), never the packaged content, which later builds may change. A
// copy that has its staff, or whose teams have none, as the fictional set, is
// returned as it is.
import { z } from "zod";
import frozen from "./staff-v15.json";
import { withFields } from "./state-fields";

/** An object read as it is: unlike an object schema, it keeps its keys' order. */
const fields = z.record(z.string(), z.unknown());

/** What the migration reads of the copy's match. */
const teamsSchema = z.looseObject({
	teams: z.array(z.looseObject({ id: z.string() })),
});

/** The content copy with the staff of its teams after them, if it lacks it. */
export function withStaff(json: string): string {
	const copy = fields.parse(JSON.parse(json));
	if (copy.match === undefined) return json;
	const match = fields.parse(copy.match);
	if ("staff" in match) return json;
	const teams = new Set(teamsSchema.parse(match).teams.map(({ id }) => id));
	const staff = frozen.filter(({ team }) => teams.has(team));
	if (staff.length === 0) return json;
	// Where a new career's copy has it, so both write their keys in one order.
	copy.match = Object.fromEntries(
		Object.entries(match).flatMap(([key, value]) =>
			key === "teams"
				? [
						[key, value],
						["staff", staff],
					]
				: [[key, value]],
		),
	);
	return JSON.stringify(copy);
}

// The v15 migration of the state (plan 29, #1438): the staff positions the
// manager set, by team; any other team holds the ones its AI gives it. A
// career saved before has none set. A state that has them is returned as it
// is.

/** The state's JSON with `staffPositions`, which it lacked. */
export const withStaffPositions = (state: string): string =>
	withFields(state, "staffPositions", { staffPositions: {} });
