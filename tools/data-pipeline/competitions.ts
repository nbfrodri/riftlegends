import type { HonourCompetition } from "@rift-legends/contracts/real-player-honours";
import type { CargoRow } from "./client.ts";
import { eventOfLeague } from "./honours.ts";
import { groupBy } from "./normalization.ts";
import { compare } from "./queries.ts";

// Plan 27, R4 (#1714): Leaguepedia has a page for each phase of a competition;
// a title is of the whole competition, so its phases go together.

type Event = HonourCompetition["event"];

export interface Competition {
	name: string;
	year: number;
	event: Event;
	ends: string;
	/**
	 * Pages of its phases, first the one that gives the title and then from the
	 * last to the first: who played in any of them played the competition.
	 */
	phases: readonly string[];
	/** Undefined without a final won by a single team on record. */
	champion?: string | undefined;
	/** Who lost that final. */
	runnerUp?: string | undefined;
}

const eventNames: Readonly<Record<Exclude<Event, "league">, string>> = {
	worlds: "Worlds",
	msi: "MSI",
	firstStand: "First Stand",
};

/**
 * Phases whose split, as Leaguepedia files it, does not tell the competition:
 * the LTA of 2025, that two leagues shared; the LCK of one split a year; and
 * the LCS cups before the spring.
 */
const competitionOfPhase = new Map(
	Object.entries({
		"LTA 2025 Split 1": [
			"LTA North/2025 Season/Split 1",
			"LTA South/2025 Season/Split 1",
			"LTA/2025 Season/Split 1 Playoffs",
		],
		"LTA 2025 Championship": [
			"LTA North/2025 Season/Split 3",
			"LTA South/2025 Season/Split 3",
			"LTA/2025 Season/Regional Championship",
		],
		"LCK 2025": [
			"LCK/2025 Season/Rounds 1-2",
			"LCK/2025 Season/Road to MSI",
			"LCK/2025 Season/Rounds 3-5",
			"LCK/2025 Season/Season Play-In",
			"LCK/2025 Season/Season Playoffs",
		],
		"LCK 2026": [
			"LCK/2026 Season/Rounds 1-2",
			"LCK/2026 Season/Road to MSI",
			"LCK/2026 Season/Rounds 3-4",
			"LCK/2026 Season/Season Play-In",
			"LCK/2026 Season/Season Playoffs",
		],
		"LCS 2021 Lock In": ["LCS/2021 Season/Lock In"],
		"LCS 2022 Lock In": ["LCS/2022 Season/Lock In"],
	}).flatMap(([name, pages]) => pages.map((page) => [page, name] as const)),
);

const eventOf = (row: CargoRow): Event =>
	eventOfLeague.get(row.League ?? "") ?? "league";

/** Qualifiers to an event or to a league are another competition, without a title. */
function isQualifier({ Phase, Qualifier }: CargoRow) {
	const page = Phase ?? "";
	return (
		/Regional Finals|Qualifiers/.test(page) ||
		(Qualifier === "1" && !page.endsWith("/Play-In"))
	);
}

function nameOf(row: CargoRow) {
	const page = row.Phase ?? "";
	const event = eventOf(row);
	if (event !== "league") return `${eventNames[event]} ${row.Year}`;
	const [league, , ...rest] = page.split("/");
	const split = (row.Split || rest.join("/")).replace(
		/[ /](?:Season|Playoffs|Placements)$/,
		"",
	);
	return competitionOfPhase.get(page) ?? `${league} ${row.Year} ${split}`;
}

/** The phase that gives the title: the last of the playoffs, if there are any. */
function decidingPhase(phases: readonly CargoRow[]) {
	const deciding = phases.filter(
		({ Phase }) => !/Play-In$|Road to/.test(Phase ?? ""),
	);
	const playoffs = deciding.filter(({ Playoffs }) => Playoffs === "1");
	return latestFirst(playoffs.length ? playoffs : deciding)[0];
}

function latestFirst(phases: readonly CargoRow[]) {
	const date = (row: CargoRow) => `${row.Ends ?? ""} ${row.Phase}`;
	return [...phases].sort((a, b) => compare(date(b), date(a)));
}

/**
 * Winner and loser of the final. First of a table is not a title: every one on
 * record is a stage of a competition decided later. Two firsts are the ones of
 * two groups.
 */
function finalists(places: readonly CargoRow[]) {
	const only = (place: string, outcome: string) => {
		const teams = places.filter(({ Place }) => Place === place);
		return teams.length === 1 && teams[0]?.Outcome === outcome
			? (teams[0].Team ?? undefined)
			: undefined;
	};
	const champion = only("1", "Win");
	return { champion, runnerUp: champion && only("2", "Loss") };
}

/** The competitions of a year, from the rows of their phases. */
export function competitionsOf(
	phases: readonly CargoRow[],
	places: readonly CargoRow[],
): Competition[] {
	const placesOf = groupBy(places, ({ Phase }) => Phase ?? "");
	const own = phases.filter((row) => !isQualifier(row));
	return [...groupBy(own, nameOf)].flatMap(([name, rows]) => {
		const deciding = decidingPhase(rows);
		if (!deciding) return [];
		return {
			name,
			year: Number(deciding.Year),
			event: eventOf(deciding),
			ends: deciding.Ends ?? "",
			phases: [
				...new Set(
					[deciding, ...latestFirst(rows)].flatMap(({ Phase }) => Phase ?? []),
				),
			],
			...finalists(placesOf.get(deciding.Phase ?? "") ?? []),
		};
	});
}
