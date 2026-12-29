import { readFileSync, writeFileSync } from "node:fs";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import {
	IDENTITY_IDS,
	type RegionStyles,
	regionStylesSchema,
} from "@rift-legends/contracts/region-styles";
import {
	detectIdentities,
	type IdentityChampion,
	type IdentityPick,
	type Tier,
} from "../../packages/core/pipeline.ts";
import { rankTiers, roles } from "./champion-presence.ts";
import { leagues as mainLeagues } from "./scope.ts";
import { seasonOf } from "./season.ts";

type Game = RealSnapshot["games"][number];
type Role = (typeof roles)[number];

/** Largest bias: one tier step in fixed point (plan 18, decision 1). */
export const REGION_CAP = 10000;
/** Games that weigh as much as the league's data when shrinking a bias. */
const PRIOR_GAMES = 20;
/** Tempo deviation from the mean (10 %) under which the curve stays 0 (M14). */
const TEMPO_THRESHOLD = 0.1;

/**
 * Second divisions inherit the style of their region (M15). Leaguepedia short
 * names; completed when the second divisions enter the content (plan 19).
 */
const secondDivisions: Readonly<Record<string, string>> = {
	"LCK CL": "LCK",
	LDL: "LPL",
	LFL: "LEC",
	NACL: "LCS",
	"CBLOL Academy": "CBLOL",
};

/** What the styles read of a published champion. */
export interface StyleChampion extends Omit<IdentityChampion, "positions"> {
	readonly positions: readonly { role: Role; tier: Tier; power?: number }[];
}

interface League {
	id: string;
	games: readonly Game[];
}

const tierIndex: readonly Tier[] = ["S+", "S", "A", "B", "C", "D"];
const fixed = (value: number) => Math.round(value * REGION_CAP);
const clamp = (value: number) =>
	Math.max(-REGION_CAP, Math.min(REGION_CAP, value));
/** Weight of the data against `PRIOR_GAMES`, with `n` observations. */
const shrink = (n: number) => n / (n + PRIOR_GAMES);
const mean = (values: readonly number[]) =>
	values.reduce((sum, value) => sum + value, 0) / values.length;

/** Picks of each champion in each role, bans per champion and team drafts. */
function countLeague(
	games: readonly Game[],
	known: ReadonlyMap<string, IdentityChampion>,
) {
	const picks = new Map<string, number>();
	const bans = new Map<string, number>();
	const identities = new Map<string, number>();
	let kills = 0;
	let seconds = 0;
	function countPicks(game: Game, teamId: string) {
		const draft: IdentityPick[] = [];
		for (const line of game.lines) {
			if (line.team !== teamId) continue;
			kills += line.kills ?? 0;
			const champion = line.champion && known.get(line.champion);
			if (!champion || !line.role) continue;
			const key = `${champion.id}/${line.role}`;
			picks.set(key, (picks.get(key) ?? 0) + 1);
			draft.push({ champion, role: line.role });
		}
		return draft;
	}

	for (const game of games) {
		seconds += game.lengthSeconds ?? 0;
		for (const id of new Set(game.teams.flatMap((team) => team.bans)))
			if (id) bans.set(id, (bans.get(id) ?? 0) + 1);
		for (const team of game.teams) {
			const draft = countPicks(game, team.id);
			const primary = detectIdentities(draft).primary;
			if (primary) identities.set(primary, (identities.get(primary) ?? 0) + 1);
		}
	}
	return { games: games.length, picks, bans, identities, kills, seconds };
}
type Counts = ReturnType<typeof countLeague>;

/**
 * Presence of each champion in each of its roles per league: picks in the
 * role plus bans spread by the champion's role share over all leagues.
 */
function presences(
	champions: readonly StyleChampion[],
	counts: readonly Counts[],
) {
	const rows: {
		id: string;
		role: Role;
		observed: number[];
		presence: number[];
	}[] = [];
	for (const { id, positions } of champions) {
		const all = positions.map(({ role }) =>
			counts.reduce(
				(sum, { picks }) => sum + (picks.get(`${id}/${role}`) ?? 0),
				0,
			),
		);
		const total = all.reduce((sum, value) => sum + value, 0);
		for (const [index, { role }] of positions.entries()) {
			const share = total
				? (all[index] as number) / total
				: 1 / positions.length;
			const observed = counts.map(
				({ picks, bans }) =>
					(picks.get(`${id}/${role}`) ?? 0) + (bans.get(id) ?? 0) * share,
			);
			rows.push({
				id,
				role,
				observed,
				presence: observed.map((value, i) =>
					(counts[i] as Counts).games ? value / (counts[i] as Counts).games : 0,
				),
			});
		}
	}
	return rows;
}

/**
 * Place of each champion in one role in tier steps: its tier index plus how
 * far down that tier it sits, so one place counts as a fraction of a step.
 * Ties are broken by `tieBreak`, then by id.
 */
function ranks(
	rows: readonly { id: string; score: number; tieBreak: number }[],
): Map<string, number> {
	const sorted = [...rows].sort(
		(a, b) =>
			b.score - a.score ||
			b.tieBreak - a.tieBreak ||
			(a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
	);
	// The order as a score within 0 to 100, so the quotas see it unchanged.
	const tiers = rankTiers(
		sorted.map(({ id }, index) => ({
			id,
			score: ((sorted.length - index) * 100) / sorted.length,
			samples: Number.MAX_SAFE_INTEGER,
		})),
	);
	const tierOf = sorted.map(({ id }) => tiers.get(id) as Tier);
	return new Map(
		sorted.map(({ id }, index) => {
			const tier = tierOf[index] as Tier;
			const start = tierOf.indexOf(tier);
			const size = tierOf.lastIndexOf(tier) - start + 1;
			return [id, tierIndex.indexOf(tier) + (index - start) / size];
		}),
	);
}

/** Champion bias per league: tier steps from its place in the mean, shrunk and capped. */
function championBias(
	champions: readonly StyleChampion[],
	counts: readonly Counts[],
) {
	const rows = presences(champions, counts);
	const biases = counts.map(
		() => [] as { champion: string; role: Role; bias: number }[],
	);
	for (const role of roles) {
		const inRole = rows.filter((row) => row.role === role);
		const average = new Map(inRole.map((row) => [row.id, mean(row.presence)]));
		const global = ranks(
			inRole.map(({ id }) => ({
				id,
				score: average.get(id) ?? 0,
				tieBreak: 0,
			})),
		);
		for (const [league, { games }] of counts.entries()) {
			const local = ranks(
				inRole.map(({ id, presence }) => ({
					id,
					score: presence[league] as number,
					tieBreak: average.get(id) ?? 0,
				})),
			);
			for (const { id, observed } of inRole) {
				const steps = (global.get(id) ?? 0) - (local.get(id) ?? 0);
				// Absence also counts: what the mean would play there.
				const n = Math.max(
					observed[league] as number,
					(average.get(id) ?? 0) * games,
				);
				const bias = clamp(fixed(steps * shrink(n)));
				if (bias) biases[league]?.push({ champion: id, role, bias });
			}
		}
	}
	return biases.map((rows) =>
		rows.sort((a, b) =>
			a.champion < b.champion
				? -1
				: a.champion > b.champion
					? 1
					: roles.indexOf(a.role) - roles.indexOf(b.role),
		),
	);
}

/** Identity bias per league: relative deviation of its share, shrunk and capped. */
function identityBias(counts: readonly Counts[]) {
	return counts.map(({ games, identities }, league) =>
		IDENTITY_IDS.flatMap((identity) => {
			const shares = counts.map((row) =>
				row.games ? (row.identities.get(identity) ?? 0) / (2 * row.games) : 0,
			);
			const average = mean(shares);
			if (!average) return [];
			const share = shares[league] as number;
			const n = Math.max(identities.get(identity) ?? 0, average * 2 * games);
			return [
				{
					identity,
					share: fixed(share),
					bias: clamp(fixed(((share - average) / average) * shrink(n))),
				},
			];
		}),
	);
}

/** Curve bias per league: early against late, only past the tempo threshold. */
function curveBias(counts: readonly Counts[]) {
	const tempo = counts.map(({ kills, seconds }) =>
		seconds ? (kills * 60) / seconds : 0,
	);
	const average = mean(tempo);
	return tempo.map((value) => {
		const deviation = average ? value / average - 1 : 0;
		const steps =
			Math.abs(deviation) < TEMPO_THRESHOLD
				? 0
				: Math.sign(deviation) *
					Math.min(1, Math.abs(deviation) / (2 * TEMPO_THRESHOLD));
		const early = clamp(fixed(steps));
		return { tempo: value, curve: { early, mid: 0, late: early ? -early : 0 } };
	});
}

/** Regional styles of `leagues` (plan 18, M11 to M14). */
export function deriveRegionStyles(
	leagues: readonly League[],
	champions: readonly StyleChampion[],
) {
	const known = new Map(
		champions.map(({ positions, ...champion }) => [
			champion.id,
			{ ...champion, positions: positions.map(({ role }) => role) },
		]),
	);
	const counts = leagues.map(({ games }) => countLeague(games, known));
	const byChampion = championBias(champions, counts);
	const byIdentity = identityBias(counts);
	const byCurve = curveBias(counts);
	return {
		regions: leagues.map(({ id }, league) => {
			const { games, seconds } = counts[league] as Counts;
			const { tempo, curve } = byCurve[league] as (typeof byCurve)[number];
			return {
				region: id,
				games,
				tempo: {
					killsPerMinute: fixed(tempo),
					secondsPerGame: games ? Math.round(seconds / games) : 0,
				},
				champions: byChampion[league] ?? [],
				identities: byIdentity[league] ?? [],
				curve,
			};
		}),
	};
}

const real = new URL("../../packages/core/content/real/", import.meta.url);
const readJson = (file: string): unknown =>
	JSON.parse(readFileSync(new URL(file, real), "utf8"));

/** The styles of the committed snapshot and champions, with their provenance. */
export function buildRegionStyles(): RegionStyles {
	const files = mainLeagues.map(({ id }) => `${id.toLowerCase()}.json`);
	const snapshots = files.map((file) => readJson(file) as RealSnapshot);
	const season = seasonOf(snapshots);
	if (!season) throw new Error("The league snapshots have no season");
	const champions = readJson("champions/champions.json") as StyleChampion[];
	const { regions } = deriveRegionStyles(
		snapshots.map(({ league, games }) => ({
			id: league.id,
			games: games.filter(({ date }) => Number(date.slice(0, 4)) === season),
		})),
		champions,
	);
	const [first] = snapshots;
	if (!first) throw new Error("No league snapshots");
	return regionStylesSchema.parse({
		provenance: {
			source:
				"Derived from the per-league picks and bans of Leaguepedia; see real/LICENSE",
			licence: first.provenance.licence,
			attribution: first.provenance.attribution,
			retrievedAt: snapshots
				.map(({ provenance }) => provenance.retrievedAt)
				.sort()
				.at(-1),
			season,
			files,
		},
		regionCap: REGION_CAP,
		priorGames: PRIOR_GAMES,
		tempoThreshold: fixed(TEMPO_THRESHOLD),
		leagues: Object.fromEntries(
			[
				...mainLeagues.map(({ id }) => [id, id] as const),
				...Object.entries(secondDivisions),
			].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
		),
		regions,
	});
}

/** `pnpm data:region-styles`: offline, from the committed files only. */
export function writeRegionStyles() {
	const styles = buildRegionStyles();
	writeFileSync(
		new URL("region-styles.json", real),
		`${JSON.stringify(styles, null, "\t")}\n`,
	);
	return styles;
}
