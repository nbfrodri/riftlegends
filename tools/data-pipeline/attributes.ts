import {
	LEVEL_STRETCH,
	levelWeight,
} from "@rift-legends/contracts/player-level";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "../../packages/contracts/draft/player-attributes.ts";
import {
	average,
	careerPoints,
	defaultResultPoints,
	describe,
	mental,
	type Observation,
	proxies,
	rates,
	recipes,
	resultPoints,
} from "./attribute-stats.ts";
import { careerLevelShare, levelCeiling } from "./career.ts";
import type { LanePressureRow } from "./lane-pressure.ts";
import { leagueOffset } from "./league-strength.ts";
import { groupBy, idResolver } from "./normalization.ts";
import { compare } from "./queries.ts";
import { minPlayerGames } from "./season.ts";

type Game = RealSnapshot["games"][number];
type Line = Game["lines"][number];
export type Role = NonNullable<Line["role"]>;
type AttributeScores = Record<PlayerAttribute, number>;

/** Banda profesional: el percentil 0 vale 55 y el 100 vale 88 (centro 71,5). */
export const bandFloor = 55;
export const bandSpan = 33;
export const bandValue = (percentile: number) =>
	bandFloor + bandSpan * percentile;

/**
 * Percentil de rango medio (0–1) dentro del rol y liga que vuelve hacia 0,5
 * con 12 partidas previas.
 */
export function shrunkPercentile(
	data: Observation,
	cohort: readonly Observation[],
) {
	const rank = cohort.reduce(
		(total, peer) =>
			total +
			(peer.value < data.value ? 1 : peer.value === data.value ? 0.5 : 0),
		0,
	);
	return (
		0.5 + ((rank / cohort.length - 0.5) * data.samples) / (data.samples + 12)
	);
}

/**
 * Nivel: media ponderada de los 25 atributos (peso 3 en los del foco del rol,
 * siete salvo en bot, que tiene seis; 1 en el resto), estirada 1,3 sobre el
 * centro de la banda. Con 1,3, la media, el P10 y el P90 del nivel por liga
 * quedan a 1 punto como mucho de los de 20 atributos (plan 34, N21). La liga
 * ya está en los atributos. La trayectoria (0–1, ver `careerStrength`) cierra
 * hasta la mitad de la distancia al techo `levelCeiling` (94).
 */
export function playerLevel(
	attributes: AttributeScores,
	role: Role,
	career = 0,
) {
	let total = 0;
	let weights = 0;
	for (const key of PLAYER_ATTRIBUTES) {
		const weight = levelWeight(role, key);
		total += weight * attributes[key];
		weights += weight;
	}
	const center = bandValue(0.5);
	const stretch = LEVEL_STRETCH.numerator / LEVEL_STRETCH.denominator;
	const raw = center + stretch * (total / weights - center);
	// The career closes part of the gap to the ceiling, so stars barely move.
	const level =
		raw + careerLevelShare * career * Math.max(0, levelCeiling - raw);
	return Math.round(
		Math.max(30, Math.min(career > 0 ? levelCeiling : 99, level)),
	);
}

const playoffWeight = 2;

/**
 * `lanePressure` holds the percentiles measured from the timelines (#903);
 * a player without one (LPL, or no timeline games) keeps the estimate.
 */
export function attributeProfiles(
	snapshot: RealSnapshot,
	lanePressure: readonly LanePressureRow[] = [],
	/** League points; the second divisions get theirs from `league-points.ts`. */
	offset = leagueOffset[snapshot.league.id] ?? 0,
) {
	const profileOf = leagueProfiles(snapshot, lanePressure);
	return (player: string, role: Role, career = 0) =>
		withLeaguePoints(profileOf(player, role), offset, career);
}

/** The profiles inside the league, before its points: rating the games is the
 * slow part, so a search of the points does it once (#1979). */
export function leagueProfiles(
	snapshot: RealSnapshot,
	lanePressure: readonly LanePressureRow[] = [],
) {
	const measuredPressure = new Map(
		lanePressure
			.filter((row) => row.league === snapshot.league.id)
			.map((row) => [JSON.stringify([row.role, row.player]), row.bp]),
	);
	const playoffs = new Set(
		snapshot.tournaments
			.filter((tournament) => /playoff/i.test(tournament.name))
			.map((tournament) => tournament.id),
	);
	const rowsOf = (games: readonly Game[]) =>
		[...games]
			.sort((a, b) => compare(a.id, b.id))
			.flatMap((game) => {
				const sides = groupBy(game.lines, (line) => line.team);
				const weight = playoffs.has(game.tournament) ? playoffWeight : 1;
				return game.lines.flatMap((line) =>
					line.role
						? [
								{
									line,
									role: line.role,
									date: game.date,
									rates: rates(game, line, sides.get(line.team) ?? []),
									weight,
									...(game.winner ? { won: line.team === game.winner } : {}),
								},
							]
						: [],
				);
			});
	const rows = rowsOf(snapshot.games);
	// Fill the sample with each returning player's latest previous games.
	const played = new Map<string, number>();
	for (const { line } of rows)
		played.set(line.player, (played.get(line.player) ?? 0) + 1);
	const resolve = idResolver(snapshot.seasonPlayers.map(({ id }) => id));
	for (const row of rowsOf(snapshot.previousGames ?? []).sort((a, b) =>
		compare(b.date, a.date),
	)) {
		const player = resolve(row.line.player);
		if (player === undefined) continue;
		const count = played.get(player) ?? 0;
		if (count >= minPlayerGames) continue;
		played.set(player, count + 1);
		rows.push({ ...row, line: { ...row.line, player } });
	}
	const cohorts = new Map<Role, Map<string, ReturnType<typeof describe>>>();
	for (const [role, roleRows] of groupBy(rows, (row) => row.role)) {
		cohorts.set(
			role as Role,
			new Map(
				Array.from(
					groupBy(roleRows, ({ line }) => line.player),
					([id, lines]) => [id, describe(lines)],
				),
			),
		);
	}

	return cohortProfiles(cohorts, measuredPressure);
}

/** What each player of a league did, by role. */
export type RoleCohort = Map<string, ReturnType<typeof describe>>;
type Cohorts = ReadonlyMap<Role, RoleCohort>;

export function rankedProfiles(cohorts: Cohorts, offset: number) {
	const profileOf = cohortProfiles(cohorts);
	return (player: string, role: Role, career = 0) =>
		withLeaguePoints(profileOf(player, role), offset, career);
}

/** An attribute inside its league, before the league points and the career. */
interface LeagueValue {
	attribute: PlayerAttribute;
	value: number;
	estimated: boolean;
}

export function withLeaguePoints(
	values: readonly LeagueValue[],
	offset: number,
	career = 0,
) {
	const rated = values.map(({ attribute, value }) => {
		const base = Math.round(Math.max(40, Math.min(97, value + offset)));
		const boosted = value + offset + (careerPoints[attribute] ?? 0) * career;
		// With a career the attribute stops at 95, but never drops below its base.
		return [
			attribute,
			career > 0 ? Math.max(base, Math.round(Math.min(95, boosted))) : base,
		] as const;
	});
	return {
		attributes: Object.fromEntries(rated) as AttributeScores,
		estimated: values.flatMap(({ attribute, estimated }) =>
			estimated ? [attribute] : [],
		),
	};
}

function estimatedAdjustment(
	attribute: PlayerAttribute,
	experience: number,
	result: number,
) {
	if (attribute === "experience") return 24 * experience;
	if (!(attribute in mental)) return 0;
	const [experienceWeight, resultWeight] =
		mental[attribute as keyof typeof mental];
	return experienceWeight * experience + resultWeight * result;
}

function recipeValue(
	attribute: PlayerAttribute,
	profile: ReturnType<typeof describe> | undefined,
	cohort: RoleCohort | undefined,
) {
	const recipe = recipes[attribute];
	if (!recipe || !profile || !cohort) return undefined;
	let total = 0;
	let weights = 0;
	for (const [metric, weight] of Object.entries(recipe)) {
		const data = profile.stats[metric];
		if (!data) continue;
		const peers = Array.from(cohort.values()).flatMap(
			({ stats }) => stats[metric] ?? [],
		);
		total += weight * shrunkPercentile(data, peers);
		weights += weight;
	}
	return weights > 0 ? bandValue(total / weights) : undefined;
}

export function cohortProfiles(
	cohorts: Cohorts,
	measuredPressure = new Map<string, number>(),
) {
	return (player: string, role: Role): LeagueValue[] => {
		const cohort = cohorts.get(role);
		const profile = cohort?.get(player);
		// Experience: smoothed game counts centered on the role average.
		const exposure = (games: number) => games / (games + 12);
		const typicalExposure = cohort
			? average(Array.from(cohort.values(), ({ games }) => exposure(games)))
			: 0;
		const experience = profile ? exposure(profile.games) - typicalExposure : 0;
		const result = profile?.result ?? 0;
		const center = bandValue(0.5);
		const pressure = measuredPressure.get(JSON.stringify([role, player]));
		return PLAYER_ATTRIBUTES.map((attribute) => {
			const timeline = attribute === "lanePressure" ? pressure : undefined;
			const score =
				timeline === undefined
					? recipeValue(attribute, profile, cohort)
					: bandValue(timeline / 10_000);
			const measured = score !== undefined;
			let value = score ?? center;
			if (measured) {
				value += (resultPoints[attribute] ?? defaultResultPoints) * 2 * result;
			} else value += estimatedAdjustment(attribute, experience, result);
			return {
				attribute,
				value,
				estimated:
					!measured || (proxies.has(attribute) && timeline === undefined),
			};
		});
	};
}
