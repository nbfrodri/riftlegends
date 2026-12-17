import type { StaffId, StaffPositions } from "@rift-legends/contracts";
import type { SeasonContent } from "../competition/handlers";
import type { Emitted, Outcome } from "../server/dispatcher";
import { aiPositions, assignPost, type Post } from "../staff/positions";
import type { Career, CareerState } from "./career";

// Plan 29, P1, P6–P8 (#1600): the staff positions of the career's teams. The
// manager sets the user's with `staff.assign`, which the career keeps; any
// other team holds the ones its AI gives it, which come from the content and
// are not saved. Nothing reads them yet: the systems of §4 will, from the
// next series.

const membersOf = (content: SeasonContent, team: string) =>
	(content.match.staff ?? []).filter((member) => member.team === team);

/** The positions of `team`: the ones its manager set, or its AI's. */
const positionsOf = (career: Career, team: string): StaffPositions =>
	career.staffPositions[team] ??
	aiPositions(membersOf(career.content, team)).positions;

/**
 * The AI's promotions to head coach in the content's teams (P8), one
 * `staff.promoted` each, for the career's start. Teams in content order.
 */
export function staffPromotions(content: SeasonContent): Emitted[] {
	return content.match.teams.flatMap(({ id: team }) => {
		const { promoted } = aiPositions(membersOf(content, team));
		return promoted ? [{ type: "staff.promoted", team, ...promoted }] : [];
	});
}

const wrongAction = {
	ok: false as const,
	error: { code: "wrong-action" as const, params: {} },
};

/**
 * The `staff.assign` command (P1–P4): `person` of the user's team to `post`.
 * Another team, someone not of the user's, no club or no change answer
 * `wrong-action` (P6).
 */
export function assignStaff(
	state: CareerState,
	{
		team,
		post,
		person,
		swap,
	}: { team: string; post: Post; person: StaffId | null; swap: boolean },
): Outcome<CareerState> {
	const { career } = state;
	if (!career || career.sacked || team !== career.team) return wrongAction;
	const members = membersOf(career.content, team);
	if (person !== null && !members.some(({ id }) => id === person))
		return wrongAction;
	const before = positionsOf(career, team);
	const after = assignPost(before, { post, person, swap });
	if (after === before) return wrongAction;
	return {
		ok: true,
		state: {
			...state,
			career: {
				...career,
				staffPositions: { ...career.staffPositions, [team]: after },
			},
		},
		facts: [{ type: "staff.assigned", team, post, person, before, after }],
	};
}
