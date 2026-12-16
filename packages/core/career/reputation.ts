import { clamp, idiv } from "../math/int";
import type { Fact } from "../server/dispatcher";

// The manager's reputation (plan 14 §6, S5 and R1 to R5). Pure, without dice
// and never saved: it is a function of the facts, in fixed point from 0 to
// 10,000. Forty per cent is the finishing places of the last 3 seasons, 30 %
// the titles and 30 % the level of the leagues they were won in.

export const REPUTATION_MAX = 10000;

const WEIGHTS = { placements: 40, titles: 30, level: 30 } as const;
/** The seasons that count. */
const WINDOW = 3;
/** Two titles in the best league give the full title score. */
const TITLES_FOR_FULL = 2;

/** What a finished season says about the user's team. */
export interface SeasonRecord {
	readonly season: number;
	/** Level of the team's league, 0 to 10,000. */
	readonly level: number;
	/** The team's final place in its league, from 1. */
	readonly placement: number;
	/** Teams that took part in that ranking. */
	readonly teams: number;
	/** The level of the league of each title won (internationals: the best). */
	readonly titles: readonly number[];
}

/** The club the career starts with: its place and its league's level. */
export type StartClub = Pick<SeasonRecord, "level" | "placement" | "teams">;

interface Part {
	/** The part on its own, 0 to 10,000. */
	readonly score: number;
	/** Its share of the total, in per cent. */
	readonly weight: number;
	/** What it adds to the total. */
	readonly points: number;
}

export interface Reputation {
	readonly value: number;
	/** How many seasons the value is made of (0: the starting club). */
	readonly seasons: number;
	readonly parts: Record<keyof typeof WEIGHTS, Part>;
}

const placementScore = ({ placement, teams }: StartClub) =>
	teams <= 1
		? REPUTATION_MAX
		: clamp(
				idiv((teams - placement) * REPUTATION_MAX, teams - 1),
				0,
				REPUTATION_MAX,
			);

const mean = (values: readonly number[]) =>
	values.length
		? idiv(
				values.reduce((sum, n) => sum + n, 0),
				values.length,
			)
		: 0;

const part = (key: keyof typeof WEIGHTS, score: number): Part => ({
	score,
	weight: WEIGHTS[key],
	points: idiv(score * WEIGHTS[key], 100),
});

/**
 * The reputation after `seasons` (oldest first). With none, the starting
 * club stands in for the season (R2); with fewer than 3, what there is counts.
 */
export function reputation({
	seasons,
	start,
}: {
	readonly seasons: readonly SeasonRecord[];
	readonly start: StartClub;
}): Reputation {
	const window: readonly (StartClub & { titles?: readonly number[] })[] =
		seasons.length ? seasons.slice(-WINDOW) : [start];
	const titles = window.flatMap((entry) => entry.titles ?? []);
	const parts = {
		placements: part("placements", mean(window.map(placementScore))),
		titles: part(
			"titles",
			clamp(
				idiv(
					titles.reduce((sum, level) => sum + level, 0),
					TITLES_FOR_FULL,
				),
				0,
				REPUTATION_MAX,
			),
		),
		level: part("level", mean(window.map(({ level }) => level))),
	};
	const value = clamp(
		parts.placements.points + parts.titles.points + parts.level.points,
		0,
		REPUTATION_MAX,
	);
	return { value, seasons: seasons.slice(-WINDOW).length, parts };
}

/** What a day without a club takes off the ceiling of the offers. */
const WAIT_DROP_PER_DAY = 50;
/** The ceiling never goes under this, so there are always some offers. */
const MIN_OFFER_LEVEL = 2500;

/**
 * The best club level (same 0 to 10,000 scale as a league's) that may be
 * offered to `value` after `waitedDays` sacked (R4, O13): it never goes down
 * as the reputation goes up, and goes down the longer the user waits.
 */
export const maxOfferLevel = (value: number, waitedDays = 0) =>
	clamp(
		clamp(value, 0, REPUTATION_MAX) - waitedDays * WAIT_DROP_PER_DAY,
		MIN_OFFER_LEVEL,
		REPUTATION_MAX,
	);

// What the facts say (R3).

interface SeasonCreated {
	year: number;
	humanTeam?: string;
	competitions: {
		id: string;
		kind: string;
		stages: { id: string }[];
	}[];
	teams: { id: string; competition: string; rank: number }[];
}
interface StageFinished {
	competition: string;
	stage: string;
	standings: { team: string; rank: number }[];
}

/** The level of a league: how high its teams' seeds are among all teams. */
function leagueLevel(teams: SeasonCreated["teams"], league: string): number {
	const own = teams.filter(({ competition }) => competition === league);
	if (!own.length || teams.length < 2) return 0;
	const above = own.reduce((sum, { rank }) => sum + rank - 1, 0);
	return clamp(
		REPUTATION_MAX -
			idiv(above * REPUTATION_MAX, own.length * (teams.length - 1)),
		0,
		REPUTATION_MAX,
	);
}

interface Folded {
	readonly seasons: SeasonRecord[];
	readonly start: StartClub | null;
}

/** Where `team` finished a league: teams that went further rank above it. */
function placementIn(
	reached: ReadonlyMap<string, [number, number]>,
	team: string,
) {
	const own = reached.get(team);
	if (!own) return null;
	let ahead = 0;
	for (const [stage, rank] of reached.values())
		if (stage > own[0] || (stage === own[0] && rank < own[1])) ahead++;
	return { placement: ahead + 1, teams: reached.size };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function fold(facts: readonly Fact[]): Folded {
	const seasons: SeasonRecord[] = [];
	let career: string | undefined;
	let start: StartClub | null = null;
	let current: {
		created: SeasonCreated;
		team: string;
		league: string;
		reached: Map<string, [number, number]>;
		titles: number[];
		done: boolean;
	} | null = null;
	const close = () => {
		if (!current?.done) return;
		const { created, league, team, reached, titles } = current;
		const place = placementIn(reached, team);
		if (place)
			seasons.push({
				season: created.year,
				level: leagueLevel(created.teams, league),
				titles: [...titles],
				...place,
			});
	};
	for (const fact of facts) {
		if (fact.type === "career.created")
			career = (fact as unknown as { team: string }).team;
		else if (fact.type === "season.created") {
			close();
			const created = fact as unknown as SeasonCreated;
			const team = career ?? created.humanTeam;
			const league = created.teams.find(({ id }) => id === team)?.competition;
			current =
				team && league
					? {
							created,
							team,
							league,
							reached: new Map(),
							titles: [],
							done: false,
						}
					: null;
			if (current && !start) {
				const rivals = created.teams.filter(
					({ competition }) => competition === current?.league,
				);
				const own = created.teams.find(({ id }) => id === team);
				start = {
					level: leagueLevel(created.teams, current.league),
					teams: rivals.length,
					placement:
						rivals.filter(({ rank }) => rank < (own?.rank ?? 0)).length + 1,
				};
			}
		} else if (fact.type === "competition.stageFinished" && current) {
			const { created, team, league } = current;
			const { competition, stage, standings } =
				fact as unknown as StageFinished;
			const own = created.competitions.find(({ id }) => id === competition);
			const index = own?.stages.findIndex(({ id }) => id === stage) ?? -1;
			if (!own || index < 0) continue;
			const last = index === own.stages.length - 1;
			if (competition === league)
				for (const row of standings)
					current.reached.set(row.team, [index, row.rank]);
			if (last && standings.find(({ rank }) => rank === 1)?.team === team)
				current.titles.push(
					own.kind === "international"
						? REPUTATION_MAX
						: leagueLevel(created.teams, competition),
				);
			if (last && competition === league) current.done = true;
		}
	}
	close();
	return { seasons, start };
}

/** The finished seasons of the user's team that the facts tell of. */
export const seasonRecords = (facts: readonly Fact[]) => fold(facts).seasons;

/** The reputation the facts give; zero before any season is created (R3). */
export function reputationOfFacts(facts: readonly Fact[]): Reputation {
	const { seasons, start } = fold(facts);
	return reputation({
		seasons,
		start: start ?? { level: 0, placement: 2, teams: 2 },
	});
}
