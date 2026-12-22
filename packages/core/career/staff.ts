import type { StaffId, StaffPositions } from "@rift-legends/contracts";
import type { SeasonContent } from "../competition/handlers";
import type { Emitted, Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import {
	aiPositions,
	assignPost,
	type Post,
	reachable,
	samePositions,
	withoutDeparted,
} from "../staff/positions";
import type { Career, CareerState } from "./career";
import type { Move } from "./history";

// Plan 29, P1, P6–P8 (#1600): the staff positions of the career's teams. The
// manager sets the user's with `staff.assign`, which the career keeps; any
// other team holds the ones its AI gives it, which come from the content and
// are not saved. Nobody keeps a post in a club they left (#1938). Nothing
// reads them yet: the systems of §4 will, from the next series.

const membersOf = (content: Pick<SeasonContent, "match">, team: string) =>
	(content.match.staff ?? []).filter((member) => member.team === team);

/** The career's copy with the staff's moves so far (#1938). */
const currentContent = ({ season, content }: Career) =>
	season.season?.content ?? content;

/** The positions of `team`: the ones its manager set, or its AI's. */
const teamPositions = (career: Career, team: string): StaffPositions =>
	career.staffPositions[team] ??
	aiPositions(membersOf(currentContent(career), team)).positions;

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
	const members = membersOf(currentContent(career), team);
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
 * Who left each club after its posts were last assigned: coming back does not
 * give them their post again. It reads the same from the moves of one block as
 * from all the career's, when it is opened.
 */
function departures(moves: readonly Move[]) {
	const left = new Map<string, Set<string>>();
	for (const { kind, person, from, to } of moves) {
		if (kind !== "staff" || from === null) continue;
		if (from === to) left.delete(from);
		else if (person) left.set(from, (left.get(from) ?? new Set()).add(person));
	}
	return left;
}

/**
 * The saved positions of each club once `moves` are made, without whoever is
 * not in it or has left it (Q3).
 */
export function staffedBy(
	positions: Career["staffPositions"],
	content: Pick<SeasonContent, "match">,
	moves: readonly Move[],
): Career["staffPositions"] {
	const left = departures(moves);
	return Object.fromEntries(
		Object.entries(positions).map(([team, posts]) => {
			const kept = membersOf(content, team)
				.map(({ id }) => id)
				.filter((id) => !left.get(team)?.has(id));
			return [team, withoutDeparted(posts, new Set(kept))];
		}),
	);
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
