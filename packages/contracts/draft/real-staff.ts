import { z } from "zod";
import { isBirthDate } from "../age.ts";
import { COUNTRY_CODES } from "../country-codes.ts";
import { staffRole } from "../staff.ts";

// Plan 29 (#1437): `content/real/staff-roles.json`, what the data pipeline
// keeps of each real staff from Leaguepedia. Only derived facts: no role
// labels, links or legal names.

const text = z.string().min(1);
const count = z.int().min(0);

/** One person on a real staff. */
export const realStaffSource = z.strictObject({
	id: text,
	name: text,
	team: text,
	/** Place in the Leaguepedia roster; 100 when it does not say. */
	order: count,
	/** The concrete role Leaguepedia gives, if it gives one. */
	role: staffRole.exactOptional(),
	/** First year on any staff. */
	since: count.exactOptional(),
	/** League playoffs won before the season, as a player or on a staff. */
	titles: count,
	internationalTitles: count,
	nationality: z
		.string()
		.refine((code) => COUNTRY_CODES.has(code))
		.exactOptional(),
	birthDate: z
		.string()
		.refine((value) => isBirthDate(value))
		.exactOptional(),
});
export type RealStaffSource = z.output<typeof realStaffSource>;

export const realStaffRoles = z.strictObject({
	provenance: z.strictObject({
		source: text,
		domain: text,
		retrievedAt: z.string(),
		licence: text,
		attribution: text,
		queries: z.array(z.strictObject({ url: text, retrievedAt: text })),
	}),
	staff: z.array(realStaffSource),
});
export type RealStaffRoles = z.output<typeof realStaffRoles>;
