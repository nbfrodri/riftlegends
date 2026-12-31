import {
	type Personality,
	STAFF_YEAR_ATTRIBUTES,
	type StaffAttribute,
	type StaffMember,
} from "@rift-legends/contracts";
import { clamp, idiv } from "../math/int";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";

/** Median age at the first staff job in the top leagues' 2026 snapshot. */
const FIRST_JOB_AGE = 25;

export function withBirthYear(
	member: StaffMember,
	since?: number,
): StaffMember {
	if (member.birthDate || since === undefined) return member;
	return {
		...member,
		birthDate: String(since - FIRST_JOB_AGE),
		estimated: [...(member.estimated ?? []), "birthDate"],
	};
}

const CREATIVE = new Set<Personality>(["pocket", "flex", "architect"]);

function growth(value: number, age: number | undefined) {
	if (age === undefined) return 0;
	if (age > 45) return value < 80 ? 1 : 0;
	return value < 40 ? 3 : value < 80 ? 2 : 1;
}

/** One pace for life. Half a point is paid every other year, from age 40. */
function decline(
	age: number | undefined,
	seed: number,
	person: string,
	style: Personality,
) {
	if (age === undefined || age < 40) return 0;
	const rng = createRng(
		deriveSeed(seed, SCOPES.staffAging, ...idWords(person)),
	);
	const pace = int(rng, 0, 2);
	return CREATIVE.has(style) ? idiv(pace + (age % 2), 2) : pace;
}

/** Each changed rating, with the points actually gained from age and results. */
export function staffChanges(
	attributes: StaffMember["attributes"],
	age: number | undefined,
	seed: number,
	person: string,
	style: Personality,
	bonus: number,
) {
	const changes: Partial<Record<StaffAttribute, [number, number, number]>> = {};
	function change(key: StaffAttribute, years: number, lived: number) {
		const start = attributes[key];
		const aged = clamp(start + years, 0, 100);
		const value = clamp(aged + lived, 0, 100);
		if (value !== start) changes[key] = [value, aged - start, value - aged];
	}
	const loss = decline(age, seed, person, style);
	for (const key of STAFF_YEAR_ATTRIBUTES) {
		const fades = key === "creativity" || key === "openMindedness";
		const lived = key === "experience" || key === "reputation" ? bonus : 0;
		change(key, fades ? -loss : growth(attributes[key], age), lived);
	}
	return changes;
}
