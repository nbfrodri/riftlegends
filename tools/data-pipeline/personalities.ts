import type { EstimatedTrait } from "@rift-legends/contracts";
import type { PlayerPersonality } from "@rift-legends/contracts/player-personalities";
import type { CareerYear } from "@rift-legends/contracts/real-player-careers";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { PlayerHistory } from "./history.ts";
import type { Honours } from "./honours.ts";
import { seedOf } from "./normalization.ts";
import { compare } from "./queries.ts";

// Plan 17, §3 and C3 (#1615): the personality of a real player, estimated from
// their career. The first signal that holds decides: loyal, mercenary,
// ambitious and homebody, the weakest (decision of 2026-12-23).

/** Known years in a row at one club that make a player loyal; years without data are skipped. */
const LOYAL_YEARS = 5;
/** Changes of club that make a mercenary. */
const MERCENARY_MOVES = 4;
/** Years competing, all of them at home, that make a homebody. */
const HOMEBODY_YEARS = 5;

/**
 * Clubs that changed their name, or whose organisation took a new one, by
 * their Leaguepedia page of then: staying there is not a change of club.
 */
const presentName = new Map([
	["APK Prince", "SeolHaeOne Prince"],
	["Afreeca Freecs", "DN SOOPers"],
	["Clutch Gaming", "Dignitas"],
	["Cloud9 Challenger", "Cloud9"],
	["Counter Logic Gaming", "NRG"],
	["DAMWON Gaming", "Dplus Kia"],
	["DRX", "Kiwoom DRX"],
	["DWG KIA", "Dplus Kia"],
	["DragonX", "Kiwoom DRX"],
	["Excel Esports", "GIANTX"],
	["Fredit BRION", "HANJIN BRION"],
	["Incredible Miracle", "Kiwoom DRX"],
	["KSV eSports", "Gen.G"],
	["KT Rolster Arrows", "KT Rolster"],
	["Kingzone DragonX", "Kiwoom DRX"],
	["Liiv SANDBOX", "BNK FEARX"],
	["Longzhu Gaming", "Kiwoom DRX"],
	["MAD Lions KOI", "Movistar KOI"],
	["MGN Vikings Esports", "MVK Esports"],
	["NRG Esports", "NRG"],
	["Rogue Warriors", "Anyone's Legend"],
	["SANDBOX Gaming", "BNK FEARX"],
	["SK Telecom T1", "T1"],
	["SK Telecom T1 2", "T1"],
	["SK Telecom T1 K", "T1"],
	["Samsung Galaxy", "Gen.G"],
	["SinoDragon Gaming", "Dominus Esports"],
	["Snake Esports", "LNG Esports"],
	["Splyce", "Movistar KOI"],
	["Suning", "Weibo Gaming"],
	["TALON (Hong Kong Team)", "PSG Talon"],
	["Team BDS", "Shifters"],
	["Team Dynamics", "Nongshim RedForce"],
	["Team Whales", "Team Secret Whales"],
	["Topsports Gaming", "Top Esports"],
	["Vici Gaming", "Rare Atom"],
	["Victory Five", "Ninjas in Pyjamas.CN"],
	["eStar (Chinese Team)", "Ultra Prime"],
]);
const sameClub = (name: string) => presentName.get(name) ?? name;

/**
 * Region a nationality belongs to. Countries whose own league closed or
 * merged into others (Latin America, Oceania) have none.
 */
const homeRegions: Readonly<Record<string, string>> = {
	LCK: "KR",
	LPL: "CN",
	LCP: "HK JP TW VN",
	LCS: "CA US",
	CBLOL: "BR",
	LEC: "AT BE BG CH CZ DE DK EE ES FI FR GB GR HR HU IE IL IT LT LV NL NO PL PT RO RS RU SE SI SK TR UA",
};
const homeOf = new Map(
	Object.entries(homeRegions).flatMap(([region, countries]) =>
		countries.split(" ").map((country) => [country, region] as const),
	),
);

export interface PersonalityInput {
	readonly id: string;
	readonly nationality?: string | undefined;
	/** The season in play. */
	readonly season: number;
	/** One row a year, the season in play included. */
	readonly career: readonly CareerYear[];
	readonly honours?: Pick<Honours, "titles" | "lostFinals"> | undefined;
}

interface Stay {
	readonly club: string;
	readonly years: number[];
}

/**
 * The stays of a career in order. The clubs of one year have no dates, so the
 * one of the year before goes first and the one of the year after, last.
 */
function staysOf(clubsByYear: ReadonlyMap<number, ReadonlySet<string>>) {
	const years = [...clubsByYear].sort(([a], [b]) => a - b);
	const stays: Stay[] = [];
	for (const [index, [year, clubs]] of years.entries()) {
		const next = years[index + 1]?.[1];
		const place = (club: string) => {
			if (club === stays.at(-1)?.club) return 0;
			return next?.has(club) ? 2 : 1;
		};
		const ordered = [...clubs].sort(
			(a, b) => place(a) - place(b) || compare(a, b),
		);
		for (const club of ordered) {
			const last = stays.at(-1);
			if (last?.club === club) last.years.push(year);
			else stays.push({ club, years: [year] });
		}
	}
	return stays;
}

function clubsByYear({ career, honours }: PersonalityInput) {
	const clubs = new Map<number, Set<string>>();
	const add = (year: number, name: string) =>
		clubs.set(year, (clubs.get(year) ?? new Set()).add(sameClub(name)));
	for (const row of career) for (const club of row.clubs) add(row.year, club);
	// A final also says which club the player was at.
	for (const { year, team } of finalsOf(honours)) add(year, team);
	return clubs;
}

const finalsOf = (honours: PersonalityInput["honours"]) => [
	...(honours?.titles ?? []),
	...(honours?.lostFinals ?? []),
];

/** Each finished stay reached at least as many finals as the one before, and the last more than the first. */
function climbs(stays: readonly Stay[], input: PersonalityInput) {
	const finals = finalsOf(input.honours);
	const reached = stays
		.filter(({ years }) => (years[0] ?? input.season) < input.season)
		.map(
			({ club, years }) =>
				finals.filter(
					({ year, team }) => sameClub(team) === club && years.includes(year),
				).length,
		);
	return (
		reached.every((count, index) => count >= (reached[index - 1] ?? 0)) &&
		(reached.at(-1) ?? 0) > (reached[0] ?? 0)
	);
}

function staysHome({ career, nationality }: PersonalityInput) {
	const home = homeOf.get(nationality ?? "");
	const played = career.filter(({ regions }) => regions.length > 0);
	return (
		played.length >= HOMEBODY_YEARS &&
		played.every(({ regions }) => regions.every((region) => region === home))
	);
}

/** Always an estimate: without a clear signal, the id decides between two. */
export function estimatePersonality(
	input: PersonalityInput,
): PlayerPersonality {
	const stays = staysOf(clubsByYear(input));
	if (stays.some(({ years }) => years.length >= LOYAL_YEARS)) return "loyal";
	if (stays.length > MERCENARY_MOVES) return "mercenary";
	if (climbs(stays, input)) return "ambitious";
	if (staysHome(input)) return "homebody";
	return seedOf(input.id, "personality") % 2 ? "competitor" : "balanced";
}

interface PersonalityPlayer {
	readonly id: string;
	readonly team: string;
	readonly nationality?: string | undefined;
	readonly estimated?: readonly EstimatedTrait[] | undefined;
}

/** Each player with their estimated personality, marked last in `estimated`. */
export function assignPersonalities<Player extends PersonalityPlayer>(
	players: readonly Player[],
	{
		season,
		snapshots,
		careers,
		histories,
	}: {
		season: number;
		snapshots: readonly RealSnapshot[];
		careers: ReadonlyMap<string, readonly CareerYear[]>;
		histories: ReadonlyMap<string, PlayerHistory>;
	},
) {
	const thisSeason = clubsOfSeason(snapshots);
	const leagueOf = new Map(
		snapshots.flatMap(({ league, teams }) =>
			teams.map((team) => [team.id, league.id] as const),
		),
	);
	return players.map((player) => {
		const { id, team, nationality } = player;
		const before = careers.get(id) ?? [];
		const now = before.find(({ year }) => year === season);
		const current: CareerYear = {
			year: season,
			regions: [
				...new Set([...(now?.regions ?? []), leagueOf.get(team) ?? []].flat()),
			],
			clubs: [...new Set([...(thisSeason.get(id) ?? []), team])],
		};
		const personality = estimatePersonality({
			id,
			nationality,
			season,
			career: [...before.filter(({ year }) => year < season), current],
			honours: histories.get(id)?.honours,
		});
		const estimated: EstimatedTrait[] = [
			...(player.estimated ?? []),
			"personality",
		];
		return { ...player, personality, estimated };
	});
}

function clubsOfSeason(snapshots: readonly RealSnapshot[]) {
	const clubs = new Map<string, Set<string>>();
	for (const { games } of snapshots)
		for (const { player, team } of games.flatMap(({ lines }) => lines))
			clubs.set(player, (clubs.get(player) ?? new Set()).add(team));
	return clubs;
}
