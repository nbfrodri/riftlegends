import type {
	CoreError,
	StaffId,
	StaffPositions,
} from "@rift-legends/contracts";
import type { SeasonContent } from "../competition/handlers";
import type { Emitted, Outcome } from "../server/dispatcher";
import {
	aiPositions,
	assignPost,
	type Post,
	reachable,
	samePositions,
} from "../staff/positions";
import type { Career, CareerState } from "./career";

// Plan 29, P1, P6–P8 (#1600): the staff positions of the career's teams. The
// manager sets the user's with `staff.assign`, which the career keeps; any
// other team holds the ones its AI gives it, which come from the content and
// are not saved. Nothing reads them yet: the systems of §4 will, from the
// next series.

const membersOf = (content: SeasonContent, team: string) =>
	(content.match.staff ?? []).filter((member) => member.team === team);

/** The positions of `team`: the ones its manager set, or its AI's. */
const teamPositions = (career: Career, team: string): StaffPositions =>
	career.staffPositions[team] ??
	aiPositions(membersOf(career.content, team)).positions;

/**
 * The promotions to head coach of the content's teams without one (P8), the
 * user's too, one `staff.promoted` each, for the career's start: every team
 * starts with its AI's positions. Teams in content order.
 */
export function staffPromotions(content: SeasonContent): Emitted[] {
	return content.match.teams.flatMap(({ id: team }) => {
		const { promoted } = aiPositions(membersOf(content, team));
		return promoted ? [{ type: "staff.promoted", team, ...promoted }] : [];
	});
}

const reject = (code: CoreError["code"], params: CoreError["params"] = {}) => ({
	ok: false as const,
	error: { code, params },
});

/**
 * The `staff.assign` command (P1–P4): `person` of the user's team to `post`.
 * Another team, someone not of the user's, or no club answer `wrong-action`
 * (P6); a person to an analyst slot past the next free one,
 * `invalid-command`; and a command that leaves the positions as they are,
 * emptying a post nobody holds included, `no-change`.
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
	if (!career || career.sacked || team !== career.team)
		return reject("wrong-action");
	const members = membersOf(career.content, team);
	if (person !== null && !members.some(({ id }) => id === person))
		return reject("wrong-action");
	const before = teamPositions(career, team);
	if (person !== null && !reachable(before, post))
		return reject("invalid-command", { path: "post" });
	const after = assignPost(before, { post, person, swap });
	if (samePositions(before, after)) return reject("no-change");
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

/**
 * The staff positions once the manager leaves `from`: its AI holds them again,
 * from the content (plan 29, §3), and the new club starts from its AI's.
 */
export function leaveStaff(
	positions: Career["staffPositions"],
	from: string,
): Career["staffPositions"] {
	const { [from]: _, ...kept } = positions;
	return kept;
}
