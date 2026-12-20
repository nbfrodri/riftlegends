import { createHash } from "node:crypto";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import {
	STAFF_AREAS,
	STAFF_ATTRIBUTES,
	type StaffAttribute,
	type StaffMember,
	type StaffRole,
} from "@rift-legends/contracts/staff";
import { draftLifts } from "./coach-style.ts";
import { compare } from "./queries.ts";
import type { KnownRole, StaffSource } from "./staff-roles.ts";

// Plan 29, §6: the staff of the real content. Leaguepedia gives who they are
// and, sometimes, their role; the roster order gives the rest (D2). Every
// attribute is estimated (D3): Draft from the team's drafts, Experience and
// Reputation from years and titles, the rest around the team's level with a
// spread fixed by each person's id.

type Signal =
	| "meta"
	| "star-ban"
	| "pool-drain"
	| "comfort"
	| "pocket"
	| "flex";

/** What a team gives to estimate its staff. */
export interface StaffTeam {
	id: string;
	league: string;
	/** Mean level of its starters, 0–100. */
	level: number;
	draft: {
		games: number;
		/** Share of those games won. */
		winRate: number;
		/** Rate of each draft signal over the league's (see `draftLifts`). */
		lifts: Partial<Record<Signal, number>>;
	};
}

/** The language a country is coached in, as ISO 639-1. */
const COUNTRY_LANGUAGES: Readonly<Record<string, string>> = {
	KR: "ko",
	CN: "zh",
	TW: "zh",
	HK: "zh",
	MO: "zh",
	JP: "ja",
	VN: "vi",
	TH: "th",
	ID: "id",
	MY: "ms",
	PH: "en",
	SG: "en",
	AU: "en",
	NZ: "en",
	US: "en",
	CA: "en",
	GB: "en",
	IE: "en",
	BR: "pt",
	PT: "pt",
	AR: "es",
	CL: "es",
	CO: "es",
	MX: "es",
	PE: "es",
	UY: "es",
	VE: "es",
	ES: "es",
	FR: "fr",
	BE: "fr",
	DE: "de",
	AT: "de",
	CH: "de",
	NL: "nl",
	DK: "da",
	SE: "sv",
	NO: "no",
	FI: "fi",
	IS: "is",
	PL: "pl",
	CZ: "cs",
	SK: "sk",
	HU: "hu",
	RO: "ro",
	BG: "bg",
	GR: "el",
	CY: "el",
	TR: "tr",
	RU: "ru",
	UA: "uk",
	BY: "ru",
	RS: "sr",
	HR: "hr",
	SI: "sl",
	BA: "bs",
	MK: "mk",
	LT: "lt",
	LV: "lv",
	EE: "et",
	IT: "it",
	IL: "he",
};
/** Without a country, the language of the league. */
const LEAGUE_LANGUAGES: Readonly<Record<string, string>> = {
	LCK: "ko",
	LPL: "zh",
	LEC: "en",
	LCS: "en",
	CBLOL: "pt",
	LCP: "en",
	// Second divisions (plan 53).
	"LCK CL": "ko",
	LFL: "fr",
	LES: "es",
	PRM: "de",
	TCL: "tr",
	NACL: "en",
	LRN: "es",
	LRS: "es",
	CD: "pt",
	VCS: "vi",
	LJL: "ja",
	PCS: "zh",
};

/** Draft attributes and the signals that lift them; Live reading has none yet (TODO #249). */
const DRAFT_SIGNALS: Partial<Record<StaffAttribute, readonly Signal[]>> = {
	metaReading: ["meta"],
	preparation: ["star-ban", "pool-drain"],
	poolManagement: ["comfort"],
	creativity: ["pocket", "flex"],
};
const DRAFT = new Set<StaffAttribute>(STAFF_AREAS.draft);

/** Prior games at 50 % that pull a short record to the middle. */
const priorGames = 12;
/** Points of Draft a team gets for winning all its games instead of half. */
const draftWeight = 30;
/** Points of an attribute per unit of lift of its signal, and their cap. */
const signalWeight = 100;
const signalCap = 10;
/** Half width of the spread around the team's level, and around its drafts. */
const spread = { rest: 8, draft: 4 } as const;

const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

/** A whole number from −width to width, fixed by the person and the attribute. */
function offset(id: string, attribute: string, width: number) {
	const hash = createHash("sha256").update(`${id}\u0000${attribute}`).digest();
	return (hash.readUInt32BE(0) % (2 * width + 1)) - width;
}

function attributesOf(source: StaffSource, team: StaffTeam, season: number) {
	const { games, winRate, lifts } = team.draft;
	const drafts = (winRate * games + priorGames / 2) / (games + priorGames);
	const draftBase = team.level + draftWeight * (drafts - 0.5);
	const years = Math.max(0, season - (source.since ?? season));
	const { titles, internationalTitles: international } = source;
	const attributes = Object.fromEntries(
		STAFF_ATTRIBUTES.map((key) => {
			if (key === "experience")
				return [
					key,
					clamp(Math.min(95, 35 + 3 * years + 3 * titles + 6 * international)),
				];
			if (key === "reputation")
				return [
					key,
					clamp(Math.min(95, 25 + 2 * years + 5 * titles + 10 * international)),
				];
			if (!DRAFT.has(key))
				return [key, clamp(team.level + offset(source.id, key, spread.rest))];
			const lift = Math.max(
				0,
				...(DRAFT_SIGNALS[key] ?? []).map((signal) => lifts[signal] ?? 0),
			);
			const signal = Math.min(signalCap, signalWeight * lift);
			return [
				key,
				clamp(draftBase + signal + offset(source.id, key, spread.draft)),
			];
		}),
	);
	return attributes as Record<StaffAttribute, number>;
}

/**
 * Roles Leaguepedia does not give, in roster order: head coach and assistant
 * if nobody holds them, analysts after (D2). They are marked as estimated.
 */
function rolesOf(staff: readonly StaffSource[]) {
	const taken = new Set<StaffRole>(
		staff.flatMap(({ role }) => role?.role ?? []),
	);
	return new Map(
		staff.map((source) => {
			if (source.role) return [source.id, source.role];
			const role =
				(["headCoach", "assistantCoach"] as const).find(
					(open) => !taken.has(open),
				) ?? "analyst";
			taken.add(role);
			return [source.id, { role } as KnownRole];
		}),
	);
}

/** A staff member before the content brands its ids. */
export type StaffRow = Omit<StaffMember, "id" | "team"> & {
	id: string;
	team: string;
};

/** The staff of the content teams, in their order and then the roster's. */
export function buildStaff(
	sources: readonly StaffSource[],
	teams: readonly StaffTeam[],
	season: number,
): StaffRow[] {
	return teams.flatMap((team) => {
		const staff = sources
			.filter((source) => source.team === team.id)
			.sort((a, b) => a.order - b.order || compare(a.id, b.id));
		const roles = rolesOf(staff);
		return staff.map((source): StaffRow => {
			const fromCountry =
				source.nationality && COUNTRY_LANGUAGES[source.nationality];
			const language = fromCountry || LEAGUE_LANGUAGES[team.league] || "en";
			const knownRole = roles.get(source.id) ?? { role: "analyst" };
			return {
				id: source.id,
				team: team.id,
				name: source.name,
				knownRole,
				attributes: attributesOf(source, team, season),
				estimated: [
					...STAFF_ATTRIBUTES,
					...(source.role ? [] : (["role"] as const)),
					...(fromCountry ? [] : (["languages"] as const)),
				],
				...(source.nationality && { nationality: source.nationality }),
				languages: [language],
				...(source.birthDate && { birthDate: source.birthDate }),
			};
		});
	});
}

type Game = RealSnapshot["games"][number];

/** Each content team with its level and the record of its drafts. */
export function staffTeams(
	snapshots: readonly RealSnapshot[],
	teams: readonly { id: string; league?: string }[],
	players: readonly { team: string; level: number; sub?: boolean }[],
): StaffTeam[] {
	const games = new Map<string, Game[]>();
	const liftsOf = new Map<string, ReturnType<typeof draftLifts>>();
	for (const snapshot of snapshots) {
		const lifts = draftLifts(snapshot.games);
		for (const team of snapshot.teams) liftsOf.set(team.id, lifts);
		for (const game of snapshot.games)
			for (const { id } of game.teams) {
				const played = games.get(id) ?? [];
				played.push(game);
				games.set(id, played);
			}
	}
	return teams.map(({ id, league }) => {
		const starters = players.filter((row) => row.team === id && !row.sub);
		const played = games.get(id) ?? [];
		const lifts = liftsOf.get(id)?.(id);
		return {
			id,
			league: league ?? "",
			level: starters.length
				? starters.reduce((sum, row) => sum + row.level, 0) / starters.length
				: 50,
			draft: {
				games: played.length,
				winRate: played.length
					? played.filter((game) => game.winner === id).length / played.length
					: 0.5,
				lifts: Object.fromEntries(lifts ?? []),
			},
		};
	});
}
