import { compare } from "./queries.ts";
import { secondDivisions } from "./scope.ts";

// Plan 53, §4.4 and D9: which second-division team is the academy of a top
// club. Leaguepedia rarely fills `Teams.OrganizationPage`, so a name rule
// finds the clear ones and this table settles the rest. A doubtful link is
// never guessed: it goes to the table.

export interface AcademyTable {
	/** Links the name rule cannot read, with the academy's second division. */
	include: readonly { division: string; academy: string; club: string }[];
	/** Teams the rule would link wrongly. */
	exclude: readonly string[];
}

const academyTable: AcademyTable = {
	include: [
		// The rule finds two Karmine Corp teams; Blue is the academy.
		{ division: "LFL", academy: "Karmine Corp Blue", club: "Karmine Corp" },
		{ division: "PRM", academy: "G2 NORD", club: "G2 Esports" },
		{ division: "LFL", academy: "Vitality.Bee", club: "Team Vitality" },
		{
			division: "LCK CL",
			academy: "Nongshim Esports Academy",
			club: "Nongshim RedForce",
		},
		{ division: "CD", academy: "RED Academy", club: "RED Canids" },
		{ division: "CD", academy: "Vivo Keyd Stars Academy", club: "Keyd Stars" },
		{
			division: "PCS",
			academy: "Ground Zero Academy",
			club: "Ground Zero Gaming",
		},
	],
	exclude: ["Karmine Corp Blue Stars"],
};

interface Club {
	id: string;
	name: string;
	league: string;
}

const topOf = new Map(secondDivisions.map(({ id, top }) => [id, top]));
const key = (name: string) => name.toLowerCase().normalize("NFKC");

/** A club whose full name starts the academy's name: «T1» and «T1 Esports Academy». */
function byName(academy: Club, clubs: readonly Club[]) {
	const found = clubs.filter(
		(club) =>
			club.league === topOf.get(academy.league) &&
			key(academy.name).startsWith(`${key(club.name)} `),
	);
	return found.length === 1 ? found[0] : undefined;
}

/**
 * Links of the table for the divisions loaded, checked: two known teams of
 * one region, one per club. A division without its snapshot is left out.
 */
function tableLinks(
	second: readonly Club[],
	top: readonly Club[],
	table: AcademyTable,
) {
	const academyById = new Map(second.map((team) => [team.id, team]));
	const clubById = new Map(top.map((team) => [team.id, team]));
	const loaded = new Set(second.map((team) => team.league));
	const links = new Map<string, string>();
	for (const { division, academy, club } of table.include) {
		if (!loaded.has(division)) continue;
		const team = academyById.get(academy);
		const parent = clubById.get(club);
		if (!team || !parent)
			throw new Error(`Academy table: unknown team ${team ? club : academy}`);
		if (topOf.get(team.league) !== parent.league)
			throw new Error(`Academy table: ${academy} is not in ${club}'s region`);
		if ([...links.values()].includes(club))
			throw new Error(`Academy table: ${club} has two academies`);
		links.set(academy, club);
	}
	return links;
}

/** One academy per club, each in the second division of the club's region. */
export function academies(
	second: readonly Club[],
	top: readonly Club[],
	table: AcademyTable = academyTable,
) {
	const links = tableLinks(second, top, table);
	const excluded = new Set([...table.exclude, ...links.keys()]);
	const ruled = second
		.filter((team) => !excluded.has(team.id))
		.flatMap((team) => {
			const club = byName(team, top);
			return club ? [[team.id, club.id] as const] : [];
		});
	// Two academies for one club by name: neither is guessed.
	const claimed = new Set(links.values());
	const counts = new Map<string, number>();
	for (const [, club] of ruled) counts.set(club, (counts.get(club) ?? 0) + 1);
	for (const [academy, club] of ruled)
		if (counts.get(club) === 1 && !claimed.has(club)) links.set(academy, club);
	return [...links]
		.map(([academy, club]) => ({ club, academy }))
		.sort((a, b) => compare(a.club, b.club));
}
