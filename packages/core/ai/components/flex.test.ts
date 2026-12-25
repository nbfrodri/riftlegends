import { ROLES as ALL, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
	type Champion,
	indexContent,
	type Roster,
} from "../../content/content-index";
import { loadRealContent } from "../../content/real";
import { SCALE } from "../../math";
import { canAssign } from "../positions";
import { comfort } from "./comfort";
import { flexFor } from "./flex";

// Parsed once, when the file loads, so no test pays for it within its
// limit (#1304).
const realContent = loadRealContent();

/** The direct reading of one candidate, as before #584: match all five players to distinct champions, keeping every locked allied pick. */
function flex(
	candidate: Champion,
	positions: readonly Role[],
	allies: readonly Champion[],
	roster: Roster | undefined,
	unavailable: ReadonlySet<string>,
) {
	if (!roster || roster.size !== ALL.length || positions.length < 2) return 0;
	const trusted = positions.filter(
		(role) => comfort(roster.get(role), candidate.id) > 0,
	);
	if (trusted.length < 2) return 0;
	const pools = new Map<Role, string[]>();
	for (const [role, player] of roster) {
		pools.set(
			role,
			[...player.mains, ...player.secondary].filter(
				(id) => id !== candidate.id && !unavailable.has(id),
			),
		);
	}
	function canFillRemaining(assigned: ReadonlySet<Role>) {
		const open = ALL.filter((role) => !assigned.has(role));
		const used = new Set<string>();
		function fill(i: number): boolean {
			const role = open[i];
			if (!role) return true;
			for (const id of pools.get(role) ?? []) {
				if (used.has(id)) continue;
				used.add(id);
				if (fill(i + 1)) return true;
				used.delete(id);
			}
			return false;
		}
		return fill(0);
	}
	const options = trusted.filter((role) =>
		canAssign(allies, role, canFillRemaining),
	).length;
	return options > 1 ? (options - 1) * 2 * SCALE : 0;
}

// One decision reads the pools of the roster once (#584) and gives every
// candidate the points `flex` gives it alone.
it("gives every candidate of a decision the points of flex", async () => {
	const content = realContent.draft;
	const index = indexContent(content);
	const ids = content.champions.map((c) => c.id);
	const teams = [...index.rosters.keys()];
	const id = fc.constantFrom(...ids);
	await fc.assert(
		fc.property(
			fc.constantFrom(...teams),
			fc.uniqueArray(id, { maxLength: 4 }),
			fc.uniqueArray(id, { maxLength: 16 }),
			id,
			fc.subarray([...ALL]),
			(team, allyIds, unavailableIds, champion, positions) => {
				const roster = index.rosters.get(team);
				const allies = allyIds.flatMap((a) => index.champions.get(a) ?? []);
				const unavailable = new Set(unavailableIds);
				const candidate = index.champions.get(champion);
				if (!candidate) return;
				expect(flexFor(allies, roster, unavailable)(candidate, positions)).toBe(
					flex(candidate, positions, allies, roster, unavailable),
				);
			},
		),
		{ numRuns: 400 },
	);
});
