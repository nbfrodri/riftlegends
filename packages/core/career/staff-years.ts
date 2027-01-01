import {
	type SavedStaffYears,
	STAFF_YEAR_ATTRIBUTES,
	type StaffMember,
} from "@rift-legends/contracts";
import { ageOn } from "@rift-legends/contracts/age";
import type { RunningSeason, SeasonContent } from "../competition/handlers";
import { stageKey } from "../competition/stage-model";
import { min } from "../math/int";
import { staffChanges } from "../staff/aging";
import { heldPosts } from "../staff/positions";
import { ageDate } from "./aging";
import type { Career } from "./career";
import { titleSplits } from "./projection-season";
import { teamPositions } from "./staff";
import { everyStaff, type StaffPerson } from "./staff-people";

// Provisional points to both Experience and Reputation, per achievement.
// A winner also played the final. Each international counts once on entry.
const BONUS = { playoffs: 1, final: 1, international: 1, title: 1, cap: 4 };

function placingBonus(league: boolean, final: boolean, rank: number) {
	const playoffs = league && final ? BONUS.playoffs : 0;
	const finalist = final && rank <= 2 ? BONUS.final : 0;
	return playoffs + finalist + (rank === 1 ? BONUS.title : 0);
}

export function clubExperience({
	formats,
	stages,
}: Pick<RunningSeason, "formats" | "stages">) {
	const points = new Map<string, number>();
	function add(team: string, value: number) {
		points.set(team, min(BONUS.cap, (points.get(team) ?? 0) + value));
	}
	for (const { id: competition, kind, stages: rounds } of formats) {
		const rows = (stage: string) =>
			stages.get(stageKey({ competition, stage }))?.standings.rows ?? [];
		if (kind === "international") {
			const teams = rounds.flatMap(({ id }) => rows(id).map((row) => row.team));
			for (const team of new Set(teams)) add(team, BONUS.international);
		}
		for (const { title, final } of titleSplits(rounds)) {
			if (!title) continue;
			for (const { team, rank } of rows(title))
				add(team, placingBonus(kind === "league", final, rank));
		}
	}
	return points;
}

type Role = StaffMember["knownRole"];

/** Only an occupied post can replace a known role or confirm an estimate. */
function newRole({ knownRole, estimated }: StaffPerson, post?: Role) {
	if (!post) return;
	if (estimated?.includes("role") || post.role !== knownRole.role) return post;
	if (
		post.role === "positionalCoach" &&
		knownRole.role === "positionalCoach" &&
		post.position !== knownRole.position
	)
		return post;
}

function updatedRatings(
	before: SavedStaffYears[number]["attributes"] | undefined,
	changes: ReturnType<typeof staffChanges>,
) {
	const ratings = { ...before };
	for (const key of STAFF_YEAR_ATTRIBUTES) {
		const change = changes[key];
		if (change) ratings[key] = change[0];
	}
	return ratings;
}

export function developStaff(career: Career, closed: RunningSeason) {
	const members = everyStaff({ season: closed });
	if (!members.length) return { staffDevelopment: [], facts: [] };
	const points = clubExperience(closed);
	const teams = new Set(members.map(({ team }) => team));
	const roles = new Map<string, Role>();
	for (const team of teams) {
		if (!team) continue;
		for (const { person, post } of heldPosts(teamPositions(career, team))) {
			// Not a known role: who negotiates for the club keeps their own.
			const { role } = post;
			if (role === "sportingDirector") continue;
			roles.set(person, role === "positionalCoach" ? post : { role });
		}
	}
	const styles = new Map(
		closed.content.match.teams.map(({ id, coach }) => [id, coach?.personality]),
	);
	const years = new Map(
		career.staffDevelopment?.map((row) => [row.person, row]),
	);
	const staff = members.flatMap((member) => {
		const { id: person, team, birthDate, estimated } = member;
		const age = ageOn(birthDate, ageDate(closed.year + 1));
		const role = newRole(member, roles.get(person));
		const attributes = staffChanges(
			member.attributes,
			age,
			career.seed,
			person,
			styles.get(team ?? "") ?? "balanced",
			points.get(team ?? "") ?? 0,
		);
		if (!role && !Object.keys(attributes).length) return [];
		const previous = years.get(person);
		const ratings = updatedRatings(previous?.attributes, attributes);
		const known = role ? { knownRole: role } : {};
		years.set(person, { person, ...previous, ...known, attributes: ratings });
		return [
			{
				person,
				...(age !== undefined && { age }),
				...(estimated?.includes("birthDate") && { estimated: true }),
				...known,
				attributes,
			},
		];
	});
	return {
		staffDevelopment: [...years.values()],
		facts: staff.length ? [{ type: "staff.developed", staff }] : [],
	};
}

/** Apply the same saved ratings to the market (including free agents) and clubs. */
export function withStaffYears(
	copy: SeasonContent,
	years: SavedStaffYears = [],
): SeasonContent {
	if (!years.length) return copy;
	const byId = new Map(years.map((row) => [row.person, row]));
	function aged<P extends StaffPerson>(member: P): P {
		const own = byId.get(member.id);
		if (!own) return member;
		const { knownRole, attributes } = own;
		return {
			...member,
			attributes: { ...member.attributes, ...attributes },
			...(knownRole && { knownRole }),
			...(knownRole &&
				member.estimated && {
					estimated: member.estimated.filter((field) => field !== "role"),
				}),
		};
	}
	const { match, roster } = copy;
	return {
		...copy,
		...(match.staff && { match: { ...match, staff: match.staff.map(aged) } }),
		...(roster?.staff && {
			roster: { ...roster, staff: roster.staff.map(aged) },
		}),
	};
}
