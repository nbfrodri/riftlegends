import {
	type Competition,
	competitionSchema,
} from "@rift-legends/contracts/competition-format";
import type {
	InternationalMatch,
	RealInternationals,
} from "@rift-legends/contracts/real-internationals";
import { internationalStageName } from "./stage-names.ts";

// First Stand, MSI and Worlds as data (plan 12, deliverable 9). The structure
// is curated from what Leaguepedia shows; `international-check.ts` replays
// every real series against it. The windows come from the real dates.

type Event = RealInternationals["events"][number];
export type EventId = Event["id"];
type Stage = Competition["stages"][number];

/** Where the series of one stage are in the data. */
interface StageDef {
	id: string;
	/** Tournament page suffix; omitted when the event has a single page. */
	tournament?: string;
	tabs: readonly string[];
	/** Stage played side by side with others in the same tabs: nth group of teams. */
	group?: number;
	entrants: Stage["entrants"];
	play: Stage["play"];
	draw?: Stage["draw"];
}

interface Definition {
	stages: readonly StageDef[];
	tiebreak: Competition["tiebreak"];
	seating?: Competition["seating"];
	unverified: readonly string[];
}

const bo5 = (n: number) => Array<5>(n).fill(5);
type LeaguePlace = readonly [league: string, place: number];
const pool = (
	competition: EventId,
	places: readonly LeaguePlace[],
	group?: { index: number; count: number },
) => ({
	kind: "qualified" as const,
	competition,
	places: places.map(([league, place]) => ({ league, place })),
	...(group && { group }),
});

const winner = (stage: string, match: string) =>
	({ kind: "bracket", stage, match, result: "winner" }) as const;

const leagues = ["LCK", "LPL", "LEC", "LCP", "LCS", "CBLOL"];

/** Direct places by place, then by league in `ranking` order. */
function playInRoutes(
	event: EventId,
	slots: readonly number[],
	playIn: LeaguePlace[],
	ranking: readonly string[] = leagues,
): { opening: Stage["entrants"]; main: Stage["entrants"] } {
	const direct: LeaguePlace[] = [];
	for (let place = 1; place <= Math.max(...slots); place++) {
		for (const league of ranking) {
			if ((slots[leagues.indexOf(league)] ?? 0) < place) continue;
			if (!playIn.some(([l, p]) => l === league && p === place))
				direct.push([league, place]);
		}
	}
	return {
		opening: pool(event, playIn),
		main: [pool(event, direct), winner("playin", "GF")],
	};
}

// Places inferred from the participating leagues and openings in the snapshot.
// MSI follows the 2026 First Stand region ranking (LPL, LEC, LCK, LCS, LCP,
// CBLOL): the handbook gives the bye to the second seed of the winning region
// (LPL), Wikipedia seeds the play-in LEC, LCK, LCS, LCP (1 v 4, 2 v 3, as the
// real round 1 was played) and lists the bracket tiers LPL 1 and LEC 1, LCK 1
// and LCS 1, LCP 1 and CBLOL 1, LPL 2 and the play-in winner.
const msiRegions = ["LPL", "LEC", "LCK", "LCS", "LCP", "CBLOL"];
const msiRoutes = playInRoutes(
	"msi",
	[2, 2, 2, 2, 2, 1],
	[
		["LEC", 2],
		["LCK", 2],
		["LCS", 2],
		["LCP", 2],
	],
	msiRegions,
);
// The region that wins First Stand takes the LPL's seats, and with them the
// bye; the others keep this order. The CBLOL sends one team, so with it as the
// winner the bye goes to the best of the others (estimated: not in the sources).
const msiSeating: Competition["seating"] = {
	competition: "first-stand",
	stage: "knockout",
	leagues: msiRegions,
	leaders: 1,
	extraPlace: false,
};
// Worlds: the region of the MSI champion and the best of the others send a
// team more, LCK and LPL in 2026, so these places are theirs; `worldsSeating`
// gives them to other regions when others win. The play-in has the lowest
// seeds of LEC, LCP, CBLOL and LCS. The Swiss pots are the consecutive runs of four places, in the order of
// the real 2026 draw pools (Wikipedia, 2026 World Championship); the play-in
// winner closes pot 4.
const worldsPlayIn: LeaguePlace[] = [
	["LEC", 3],
	["LCP", 3],
	["CBLOL", 2],
	["LCS", 3],
];
const worldsPots: LeaguePlace[] = [
	["LCK", 1],
	["LPL", 1],
	["LCS", 1],
	["LEC", 1],
	["LCP", 1],
	["CBLOL", 1],
	["LCK", 2],
	["LPL", 2],
	["LCS", 2],
	["LEC", 2],
	["LCK", 3],
	["LPL", 3],
	["LCP", 2],
	["LPL", 4],
	["LCK", 4],
];
const worldsSeating: Competition["seating"] = {
	competition: "msi",
	stage: "bracket",
	leagues: ["LCK", "LPL", "LCS", "LEC", "LCP", "CBLOL"],
	leaders: 2,
	extraPlace: true,
};
const worldsRoutes = {
	opening: pool("worlds", worldsPlayIn),
	main: [pool("worlds", worldsPots), winner("playin", "GF")],
};

/** Four teams, double elimination, all Bo5; GSL groups have no grand final. */
const fourTeams = (grandFinal: 5 | null): Stage["play"] => ({
	type: "doubleElim",
	size: 4,
	upper: bo5(2),
	lower: bo5(2),
	drop: [[0, 0], [1]],
	lowerSeeds: [],
	grandFinal,
	reset: false,
});

/** Official pages the verified rules were read from (R2). */
const sources: Record<EventId, readonly string[]> = {
	"first-stand": [
		"https://en.wikipedia.org/wiki/2026_First_Stand_Tournament",
		"https://lolesports.com/en-US/news/msi-and-worlds-updates",
	],
	msi: [
		"https://lolesports.com/en-US/season/115547545029543948/handbook/115548016979679446",
		"https://lolesports.com/en-US/news/msi-and-worlds-updates",
		"https://lolesports.com/en-US/news/msi-2026-primer",
		"https://en.wikipedia.org/wiki/2026_Mid-Season_Invitational",
	],
	worlds: [
		"https://lolesports.com/en-US/news/worlds-2026-primer",
		"https://lolesports.com/en-US/season/115547545029543948/handbook/115548016979679448",
		"https://lolesports.com/en-US/news/msi-and-worlds-updates",
		"https://en.wikipedia.org/wiki/2026_League_of_Legends_World_Championship",
	],
};

/** Plan 12 §6: tiers hold places of the entry list; `avoid` in relax order. */
const msiDraw: Stage["draw"] = {
	tiers: [
		[1, 2],
		[3, 4],
		[5, 6],
		[7, 8],
	],
	meet: [
		[1, 4],
		[2, 3],
	],
	avoid: ["regionHalf"],
};
const worldsPlayInDraw: Stage["draw"] = {
	tiers: [[1, 2, 3, 4]],
	meet: [],
	avoid: [],
};
// The knockout takes the Swiss 1 to 8: 1-2 went 3-0, 3-5 went 3-1, 6-8 went
// 3-2. The primer names no rematch or region rule, and the real 2026 draw had a
// Swiss rematch (Gen.G v LYON) although others were possible.
const worldsKnockoutDraw: Stage["draw"] = {
	tiers: [
		[1, 2],
		[3, 4, 5],
		[6, 7, 8],
	],
	meet: [[1, 3]],
	avoid: [],
};

// First Stand has no reason left: groups (same region apart), GSL double
// elimination, Bo5 everywhere and the cross knockout (A1 v B2, B1 v A2) match
// the event page, whose cited sources are lolesports stage pages. The groups
// are drawn from four pots of two (plan 12 §6, #631), one team of each pot per
// group and never two of a league; GSL has no tiebreakers.
const firstStandPots: LeaguePlace[] = [
	["LPL", 1],
	["LCK", 1],
	["LEC", 1],
	["LCS", 1],
	["LCP", 1],
	["CBLOL", 1],
	["LCK", 2],
	["LPL", 2],
];
const firstStandDraw: Stage["draw"] = { pots: 4, avoidSameLeague: true };
// MSI and Worlds have no reason left either (#427). MSI: 11 teams, Bo5 GSL
// play-in and Bo5 double-elimination bracket (handbook, primer); no reset, as
// the real final shows (the lower-bracket winner won it in one series); the
// bracket needs no tiebreaker. Worlds: Bo5 play-in drawn freely, Swiss to three
// wins or losses with Bo3 when a team can qualify or be eliminated, pots 1 v 4
// and 2 v 3 without one region in round 1, random same-record pairs without
// rematches later, a drawn quarterfinal (3-0 against 3-2) and a single
// elimination bracket (primer, handbook). The Swiss advances and draws by
// record only, so it ranks by series won and lost; inside a record Riot
// publishes no order and none is needed, so the default criteria stay.
const unverified = {
	"first-stand": [],
	msi: [],
	worlds: [],
} satisfies Record<EventId, string[]>;

/** Source URLs of the rules read for an event. */
export const formatSources = (id: EventId) => sources[id];

export const internationalDefinitions: Record<EventId, Definition> = {
	"first-stand": {
		tiebreak: [],
		unverified: unverified["first-stand"],
		stages: [
			{
				id: "groupA",
				tabs: [1, 2, 3, 4, 5].map((day) => `Groups Day ${day}`),
				group: 0,
				entrants: pool("first-stand", firstStandPots, { index: 1, count: 2 }),
				draw: firstStandDraw,
				play: fourTeams(null),
			},
			{
				id: "groupB",
				tabs: [1, 2, 3, 4, 5].map((day) => `Groups Day ${day}`),
				group: 1,
				entrants: pool("first-stand", firstStandPots, { index: 2, count: 2 }),
				draw: firstStandDraw,
				play: fourTeams(null),
			},
			{
				id: "knockout",
				tabs: ["Semifinals", "Finals"],
				entrants: [
					winner("groupA", "U2-1"),
					winner("groupB", "U2-1"),
					winner("groupA", "L2-1"),
					winner("groupB", "L2-1"),
				],
				play: { type: "singleElim", size: 4, bestOf: bo5(2) },
			},
		],
	},
	msi: {
		tiebreak: [],
		seating: msiSeating,
		unverified: unverified.msi,
		stages: [
			{
				id: "playin",
				tabs: [1, 2, 3, 4].map((day) => `Play-In Day ${day}`),
				entrants: msiRoutes.opening,
				play: fourTeams(5),
			},
			{
				id: "bracket",
				tabs: [
					"Bracket Round 1",
					"Bracket Round 2",
					"Bracket Round 3",
					"Bracket Round 4",
					"Finals",
				],
				entrants: msiRoutes.main,
				draw: msiDraw,
				play: {
					type: "doubleElim",
					size: 8,
					upper: bo5(3),
					lower: bo5(4),
					drop: [[0, 0, 0, 0], [1, 1], [3]],
					lowerSeeds: [],
					grandFinal: 5,
					reset: false,
				},
			},
		],
	},
	worlds: {
		tiebreak: [
			"seriesWins",
			"seriesLosses",
			"gameDiff",
			"headToHead",
			"tiebreakerSeries",
			"draw",
		],
		seating: worldsSeating,
		unverified: unverified.worlds,
		stages: [
			{
				id: "playin",
				tournament: "Play-In",
				tabs: ["Round 1", "Round 2", "Round 3"],
				entrants: worldsRoutes.opening,
				draw: worldsPlayInDraw,
				play: fourTeams(5),
			},
			{
				id: "swiss",
				tournament: "Main Event",
				tabs: ["Round 1", "Round 2", "Round 3", "Round 4", "Round 5"],
				entrants: worldsRoutes.main,
				draw: { pots: 4 },
				play: {
					type: "swiss",
					size: 16,
					wins: 3,
					losses: 3,
					bestOf: 1,
					decisiveBestOf: 3,
					round1: "pots",
					avoid: ["region", "rematch"],
				},
			},
			{
				id: "knockout",
				tournament: "Main Event",
				tabs: ["Quarterfinals", "Semifinals", "Finals"],
				entrants: { kind: "standing", stage: "swiss", from: 1, to: 8 },
				draw: worldsKnockoutDraw,
				play: { type: "singleElim", size: 8, bestOf: bo5(3) },
			},
		],
	},
};

/** Series of one stage, in play order. */
export function stageMatches(
	event: Pick<Event, "matches">,
	def: StageDef,
): InternationalMatch[] {
	const inTabs = event.matches.filter(
		(m) =>
			def.tabs.includes(m.tab) &&
			(!def.tournament || m.tournament.endsWith(`/${def.tournament}`)),
	);
	if (def.group === undefined) return inTabs;
	// Groups share the tabs: teams that meet, directly or not, are one group.
	const root = new Map<string, string>();
	const find = (team: string): string => {
		const parent = root.get(team) ?? team;
		return parent === team ? team : find(parent);
	};
	for (const m of inTabs) root.set(find(m.team1), find(m.team2));
	const order = [...new Set(inTabs.map((m) => find(m.team1)))];
	return inTabs.filter((m) => find(m.team1) === order[def.group as number]);
}

const weekOf = (date: string, year: number) =>
	Math.floor((Date.parse(date) - Date.UTC(year, 0, 1)) / 86_400_000 / 7);

/** Weeks from 1 January, and the most distinct match days in one week. */
function windowOf(stage: string, matches: readonly InternationalMatch[]) {
	if (!matches.length) throw new Error(`No series for the stage ${stage}`);
	const year = Number((matches[0] as InternationalMatch).date.slice(0, 4));
	const days = new Map<number, Set<string>>();
	for (const { date } of matches) {
		const week = weekOf(date, year);
		days.set(week, (days.get(week) ?? new Set()).add(date));
	}
	const weeks = [...days.keys()];
	const startWeek = Math.min(...weeks);
	return {
		startWeek,
		weeks: Math.max(...weeks) - startWeek + 1,
		matchDays: Math.max(...[...days.values()].map((d) => d.size)),
	};
}

export function buildInternationalFormats(
	data: RealInternationals,
): Record<EventId, Competition> {
	const built = {} as Record<EventId, Competition>;
	for (const event of data.events) {
		const def = internationalDefinitions[event.id];
		built[event.id] = competitionSchema.parse({
			id: event.id,
			kind: "international",
			stages: def.stages.map((stage) => ({
				id: stage.id,
				name: internationalStageName(stage.id),
				window: windowOf(stage.id, stageMatches(event, stage)),
				entrants: stage.entrants,
				play: stage.play,
				draw: stage.draw,
			})),
			tiebreak: def.tiebreak,
			seating: def.seating,
			verified: def.unverified.length === 0,
		});
	}
	return built;
}

/** File name and contents of each generated format. */
export function internationalFormatFiles(
	formats: Record<EventId, Competition>,
): Record<string, Competition> {
	return Object.fromEntries(
		Object.values(formats).map((competition) => [
			`${competition.id}.json`,
			competition,
		]),
	);
}

/** Formats still waiting for a check against the rulebook, with the reasons. */
export function unverifiedFormats(formats: Record<EventId, Competition>) {
	return Object.values(formats)
		.filter(({ verified }) => !verified)
		.map(({ id }) => ({
			id,
			reasons: internationalDefinitions[id as EventId].unverified,
		}));
}
