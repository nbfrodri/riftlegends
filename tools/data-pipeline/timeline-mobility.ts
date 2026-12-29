import type { RealProChampions } from "@rift-legends/contracts/real-pro-champions";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { rolesOf } from "./timeline-roles.ts";
import { fightsOf, type roles } from "./timeline-stats.ts";
import { diveKill, isGank } from "./timeline-variety.ts";
import type { GameDigest, TimelineGame } from "./timelines.ts";

// Who dies by his champion's mobility and range (#1548, user 14-12). A laner
// of mobility 7-10 dies less often than one of 0-6 in the gank kills before
// 14:00 and under his own standing tower (4-6 dies as 0-3, so the cut is at
// 7); a melee support dies more often than a ranged one in the fights. Each
// is a rate ratio per pick over strata (the other attribute, and the role),
// each stratum weighted n1·n0 / (n1 + n0). They are rates per pick, not
// chances to die in one play: the simulation turns them into weights of who
// dies.

type Role = (typeof roles)[number];
type Laner = keyof RealProChampions["mobility"]["picks"];

/** First mobility of a mobile champion: 4-6 die as 0-3 in the ganks. */
const mobileFrom = 7;
const laners: readonly Laner[] = ["top", "mid", "bot", "support"];

/** One participant's pick: his role, and whether it is mobile and melee. */
export interface ChampionPick {
	readonly role: Role;
	readonly mobile: boolean;
	readonly melee: boolean;
}
/** The picks of one game, by participant (1-5 blue, 6-10 red). */
export type GamePicks = ReadonlyMap<number, ChampionPick>;

/** What a pick needs of each champion (`champions.json`). */
export interface PickedChampion {
	readonly mobility: number;
	readonly melee: boolean;
}

function participantPicks(
	game: RealSnapshot["games"][number],
	sides: ReturnType<typeof rolesOf>["sides"],
	champions: ReadonlyMap<string, PickedChampion>,
) {
	const found = new Map<number, ChampionPick>();
	for (const line of game.lines) {
		const side = game.teams.findIndex((team) => team.id === line.team);
		const role = line.role as Role | undefined;
		const pid = role ? sides[side]?.[role] : undefined;
		const champion = line.champion ? champions.get(line.champion) : undefined;
		if (!role || pid === undefined || !champion) return undefined;
		found.set(pid, {
			role,
			mobile: champion.mobility >= mobileFrom,
			melee: champion.melee,
		});
	}
	return found.size === 10 ? found : undefined;
}

function fightDeaths(game: GameDigest) {
	const deaths = new Map<number, number>();
	for (const moment of fightsOf(game.deaths)) {
		if (moment.length < 2) continue;
		for (const [, pid] of moment) deaths.set(pid, (deaths.get(pid) ?? 0) + 1);
	}
	return deaths;
}

/**
 * The picks of each timeline game, from its scoreboard in the league
 * snapshots: the participant of each role by CS (`rolesOf`), its champion's
 * mobility and whether it is melee. Undefined for a game the snapshots lack, or
 * with a side CS cannot place or a champion without data.
 */
export function mobilityPicksOf(
	games: readonly Pick<TimelineGame, "id" | "digest">[],
	snapshots: readonly RealSnapshot[],
	champions: ReadonlyMap<string, PickedChampion>,
): (GamePicks | undefined)[] {
	const known = new Map(
		snapshots.flatMap(({ games: played }) =>
			played.map((game) => [game.id, game] as const),
		),
	);
	return games.map(({ id, digest }) => {
		const game = known.get(id);
		if (!game) return undefined;
		const { sides, dropped } = rolesOf(game, digest);
		if (dropped > 0) return undefined;
		return participantPicks(game, sides, champions);
	});
}

/** The picks and deaths of one stratum: the reference group first. */
interface Stratum {
	readonly picks: [number, number];
	readonly deaths: [number, number];
}

/**
 * The rate ratio, per 10,000, of the second group's deaths per pick over the
 * first's, over the strata with picks of both.
 */
function rateRatio(strata: Iterable<Stratum>) {
	let compared = 0;
	let reference = 0;
	for (const { picks, deaths } of strata) {
		const [low, high] = picks;
		if (low === 0 || high === 0) continue;
		const weight = (low * high) / (low + high);
		compared += (weight * deaths[1]) / high;
		reference += (weight * deaths[0]) / low;
	}
	return reference > 0 ? Math.round((compared * 10_000) / reference) : 10_000;
}

/** Strata by key, each counting picks and deaths of its two groups. */
function strata() {
	const all = new Map<string, Stratum>();
	return {
		add(key: string, group: 0 | 1, deaths: number) {
			const stratum = all.get(key) ?? { picks: [0, 0], deaths: [0, 0] };
			all.set(key, stratum);
			stratum.picks[group]++;
			stratum.deaths[group] += deaths;
		},
		ratio: () => rateRatio(all.values()),
	};
}

/** The deaths of each participant among the kills of `game` that `counts`. */
function deathsBy(
	game: GameDigest,
	counts: (kill: GameDigest["kills"][number]) => boolean,
) {
	const deaths = new Map<number, number>();
	for (const kill of game.kills)
		if (counts(kill)) deaths.set(kill[1], (deaths.get(kill[1]) ?? 0) + 1);
	return deaths;
}

/**
 * The pros' laners by mobility (`pro-champions.json`): their picks by role, and
 * their deaths in the gank kills (K65's) and under their own standing outer or
 * inner tower (K68's dive kills, the whole game), these also split into gank
 * kills and the rest, by role and range.
 */
export function mobility(
	games: readonly GameDigest[],
	picks: readonly (GamePicks | undefined)[],
): RealProChampions["mobility"] {
	const gank = strata();
	const dive = strata();
	const towerGank = strata();
	const towerOther = strata();
	const counts = Object.fromEntries(
		laners.map((laner) => [laner, [0, 0]]),
	) as Record<Laner, [number, number]>;
	for (const [index, game] of games.entries()) {
		const found = picks[index];
		if (!found) continue;
		const ganked = deathsBy(game, isGank);
		const dived = deathsBy(game, (kill) => diveKill(game, kill));
		const towerGanked = deathsBy(
			game,
			(kill) => diveKill(game, kill) && isGank(kill),
		);
		for (const [pid, { role, mobile, melee }] of found) {
			if (role === "jungle") continue;
			const key = `${role}:${melee}`;
			const group = mobile ? 1 : 0;
			gank.add(key, group, ganked.get(pid) ?? 0);
			const under = dived.get(pid) ?? 0;
			const underGank = towerGanked.get(pid) ?? 0;
			dive.add(key, group, under);
			towerGank.add(key, group, underGank);
			towerOther.add(key, group, under - underGank);
			counts[role][group]++;
		}
	}
	return {
		from: mobileFrom,
		picks: counts,
		gank: gank.ratio(),
		dive: dive.ratio(),
		towerGank: towerGank.ratio(),
		towerOther: towerOther.ratio(),
	};
}

/**
 * The pros' supports by range (`pro-champions.json`): their picks, ranged then
 * melee, and the deaths of the melee ones in fights (moments of two or more
 * deaths, the whole game) against the ranged ones', by mobility.
 */
export function melee(
	games: readonly GameDigest[],
	picks: readonly (GamePicks | undefined)[],
): RealProChampions["melee"] {
	const fight = strata();
	const counts: [number, number] = [0, 0];
	for (const [index, game] of games.entries()) {
		const found = picks[index];
		if (!found) continue;
		const deaths = fightDeaths(game);
		for (const [pid, pick] of found) {
			if (pick.role !== "support") continue;
			const group = pick.melee ? 1 : 0;
			fight.add(String(pick.mobile), group, deaths.get(pid) ?? 0);
			counts[group]++;
		}
	}
	return { picks: counts, fight: fight.ratio() };
}
