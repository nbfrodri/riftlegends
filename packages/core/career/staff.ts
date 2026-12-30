import type { StaffId, StaffPositions } from "@rift-legends/contracts";
import type { SeasonContent, SeasonSession } from "../competition/handlers";
import type { Emitted, Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import {
	aiPositions,
	assignPost,
	type Post,
	postOf,
	promoteHeadCoach,
	reachable,
	samePositions,
	withoutDeparted,
} from "../staff/positions";
import type { Career, CareerState } from "./career";
import { dayReached } from "./day-reached";
import type { Move } from "./history";
import { closeSearches } from "./search/state";
import { foldTenures } from "./staff-tenure";
import { dayOf } from "./waiting";

// Plan 29, P1, P6–P8 (#1600): the staff positions of the career's teams. The
// manager sets the user's with `staff.assign`, which the career keeps; any
// other team holds the ones its AI gives it, which come from the content and
// are not saved. Nobody keeps a post in a club they left (#1938). The analyst
// reads them at the first preview of each series.

const membersOf = (content: Pick<SeasonContent, "match">, team: string) =>
	(content.match.staff ?? []).filter((member) => member.team === team);

/** The career's copy with the staff's moves so far (#1938). */
const currentContent = ({ season, content }: Career) =>
	season.season?.content ?? content;

/** The positions of `team`: the ones its manager set, or its AI's. */
export const teamPositions = (career: Career, team: string): StaffPositions =>
	career.staffPositions[team] ??
	aiPositions(membersOf(currentContent(career), team)).positions;

/**
 * Freeze the posts at series start, or when reopening a pre-#1625 series. An
 * assistant on a search keeps theirs, but gives no advice (plan 58, E2).
 */
export function withSeriesStaff(career: Career, session: SeasonSession) {
	const { human } = session;
	if (!human || human.staffPositions || human.state.phase === "over")
		return session;
	const staffPositions = teamPositions(career, career.team);
	const { assistantCoach } = staffPositions;
	const assistantAway =
		!!assistantCoach && !advisingPositions(career, career.team).assistantCoach;
	return {
		...session,
		human: {
			...human,
			staffPositions,
			...(assistantAway && { assistantAway }),
		},
	};
}

/** Day-to-day advice only. A search never changes posts or the meta reading. */
export function advisingPositions(career: Career, team: string) {
	const posts = teamPositions(career, team);
	const away = career.searches?.running;
	if (!away?.length || team !== career.team) return posts;
	const busy = new Set(away.map(({ person }) => person));
	const { assistantCoach, sportingDirector, analysts, ...others } = posts;
	return {
		...others,
		...(sportingDirector &&
			!busy.has(sportingDirector) && { sportingDirector }),
		...(assistantCoach && !busy.has(assistantCoach) && { assistantCoach }),
		analysts: analysts.filter((person) => !busy.has(person)),
	};
}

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

/** The day the user acts on: their series' while it waits, or the last played. */
const today = (career: Career) =>
	(career.season.season?.pending ? dayReached({ career }) : undefined) ??
	dayOf(career.season);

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
	const fact = {
		type: "staff.assigned",
		day: today(career),
		team,
		post,
		person,
		before,
		after,
	};
	const assigned = afterAssignment(career, team, before, after, fact);
	return {
		ok: true,
		state: { ...state, career: assigned.career },
		facts: assigned.facts,
	};
}

const withPosts = (
	career: Career,
	team: string,
	posts: StaffPositions,
): Career => ({
	...career,
	staffPositions: { ...career.staffPositions, [team]: posts },
});

/** The career with the posts its staff facts say were held. */
const told = (career: Career, facts: readonly Emitted[]) => {
	const year = career.season.season?.year;
	return year === undefined
		? career
		: foldTenures(
				career,
				facts.map((fact) => ({ year, fact })),
			);
};

/**
 * Saves the posts `team` has now, so whoever comes or goes changes only their
 * own: the AI's rule would hand them all out again (plan 29, E2).
 */
export const keepPosts = (career: Career, team: string): Career =>
	withPosts(career, team, teamPositions(career, team));

/** Gives `person`, just hired by `team`, the post of the offer (F3). */
export function placeHired(
	career: Career,
	team: string,
	{ day, person, post }: { day: number; person: StaffId; post: Post },
) {
	const before = teamPositions(career, team);
	const after = assignPost(before, { post, person, swap: false });
	const fact = {
		type: "staff.assigned",
		day,
		team,
		post,
		person,
		before,
		after,
	};
	return afterAssignment(career, team, before, after, fact);
}

function afterAssignment(
	career: Career,
	team: string,
	before: StaffPositions,
	after: StaffPositions,
	fact: Emitted,
) {
	const step = {
		career: told(withPosts(career, team, after), [fact]),
		facts: [fact],
	};
	if (career.team !== team) return step;
	return closeSearches(
		step,
		"changedPost",
		(person) => postOf(before, person)?.role !== postOf(after, person)?.role,
	);
}

/** Who is head coach of `team` on `day`, and the posts around it, as a fact. */
const headCoachFact = (
	day: number,
	team: string,
	before: StaffPositions,
	after: StaffPositions,
): Emitted => ({
	type: "staff.assigned",
	day,
	team,
	post: { role: "headCoach" },
	person: after.headCoach ?? null,
	before,
	after,
});

/**
 * An AI club covers its head coach at once when `before`'s left (P8), and
 * tells who it is: the titles follow the facts, and the views, the rule.
 */
export function coverHeadCoach(
	career: Career,
	team: string,
	{ day, before }: { day: number; before: StaffPositions },
): { career: Career; facts: Emitted[] } {
	const members = membersOf(currentContent(career), team);
	const saved = career.staffPositions[team];
	const { positions, promoted } = saved
		? promoteHeadCoach(saved, members)
		: aiPositions(members);
	const { headCoach } = positions;
	if (headCoach === undefined || headCoach === before.headCoach)
		return { career, facts: [] };
	const stayed = new Set(members.map(({ id }) => id));
	const fact = promoted
		? { type: "staff.promoted", day, team, ...promoted }
		: headCoachFact(day, team, withoutDeparted(before, stayed), positions);
	const covered = saved ? withPosts(career, team, positions) : career;
	return { career: told(covered, [fact]), facts: [fact] };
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
 * The career once the manager leaves their club or is sacked: its AI holds the
 * posts again, from the content (plan 29, §3), and a new club starts from its
 * AI's. The fact says who is head coach there now, whoever came or went
 * meanwhile, and the posts they all held, which their wages remember (R2).
 */
export function leaveStaff(
	career: Career,
	day: number,
): {
	career: Career;
	facts: Emitted[];
} {
	const { team } = career;
	const { [team]: saved, ...staffPositions } = career.staffPositions;
	if (!saved) return { career, facts: [] };
	const { positions } = aiPositions(membersOf(currentContent(career), team));
	const facts = [headCoachFact(day, team, saved, positions)];
	return { career: told({ ...career, staffPositions }, facts), facts };
}
