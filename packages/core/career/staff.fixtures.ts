import {
	STAFF_ATTRIBUTES,
	type StaffMember,
	staffMember,
} from "@rift-legends/contracts";
import { packagedDraftContent } from "../content";
import { CONTENT_VERSION } from "../version";
import { careerCore, shortLeague } from "./career.fixtures";

// Careers whose content has staff, which the fictional set does not (plan 29).

export const staffPerson = (
	id: string,
	team: string,
	knownRole: StaffMember["knownRole"],
) =>
	staffMember.parse({
		id,
		team,
		name: id,
		knownRole,
		attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 50])),
		languages: ["en"],
	});

/** Forge has a full head of staff; Shoal has no head coach. */
const STAFF = [
	staffPerson("ana", "forge", { role: "headCoach" }),
	staffPerson("bo", "forge", { role: "assistantCoach" }),
	staffPerson("cy", "forge", { role: "analyst" }),
	staffPerson("dee", "shoal", { role: "assistantCoach" }),
	staffPerson("eli", "shoal", { role: "analyst" }),
];

/** The content of a league of four with `staff`. */
export const staffedContent = (staff: readonly StaffMember[]) => () => ({
	content: packagedDraftContent,
	match: { ...shortLeague(4), staff: [...staff] },
	version: CONTENT_VERSION,
});

/** Forge's career, in a league of four whose content has `staff`. */
export function staffedCareer(staff: readonly StaffMember[] = STAFF) {
	const game = careerCore({ fictional: staffedContent(staff) });
	const start = { team: "forge", content: "fictional", seed: 5 };
	return { game, created: game.send("career.create", start) };
}
