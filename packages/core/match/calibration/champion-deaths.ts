import {
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { MOBILE_FROM } from "../attribution/champion-weights";
import type { MatchState } from "../state";
import { isGank } from "./variety-ganks";
import { diversOf } from "./variety-kills";

// K73 of one game (#1548): who dies by his champion, counted as the pros'
// `pro-champions.json`. A laner's gank kills (K72's) and dive kills (K68's),
// these also split into gank kills and the rest, by mobility, within role and
// range; a support's deaths in moments of two
// deaths or more (the fights, the whole game) by range, within mobility.

/** Deaths 15 s or less apart are one moment, as in the pro digest (E0). */
const MOMENT_GAP = 15;

/** One player's pick: his side and role, and whether it is mobile and melee. */
export interface ChampionPick {
	readonly side: Side;
	readonly role: Role;
	readonly mobile: boolean;
	readonly melee: boolean;
}

/** Each player's pick in a game, by his id. */
export function picksOf(state: MatchState): Map<string, ChampionPick> {
	return new Map(
		(["blue", "red"] as const).flatMap((side) => {
			const own = state.context[side];
			return ROLES.map(
				(role) =>
					[
						own.players[role],
						{
							side,
							role,
							mobile: own.mobility[role] >= MOBILE_FROM,
							melee: own.melee[role],
						},
					] as const,
			);
		}),
	);
}

/** One stratum's row: its key, the group (1 the compared) and the deaths. */
export interface StratumRow {
	readonly key: string;
	readonly group: 0 | 1;
	readonly deaths: number;
}

const secondOf = (e: MatchEvent, k: MatchEvent["kills"][number]) =>
	(e.minute - 1) * 60 + e.second + (k.fightSecond ?? 0);

/** How many deaths of each player `counts` takes. */
function deathsBy(
	events: readonly MatchEvent[],
	counts: (e: MatchEvent, k: MatchEvent["kills"][number]) => boolean,
) {
	const deaths = new Map<string, number>();
	for (const e of events)
		for (const k of e.kills)
			if (counts(e, k)) deaths.set(k.victim, (deaths.get(k.victim) ?? 0) + 1);
	return deaths;
}

/** Each player's deaths in moments of two deaths or more. */
function fightDeaths(events: readonly MatchEvent[]) {
	const deaths = events
		.flatMap((e) =>
			e.kills.map((k) => ({ second: secondOf(e, k), victim: k.victim })),
		)
		.sort((a, b) => a.second - b.second);
	const found = new Map<string, number>();
	let moment: string[] = [];
	const close = () => {
		if (moment.length >= 2)
			for (const victim of moment)
				found.set(victim, (found.get(victim) ?? 0) + 1);
		moment = [];
	};
	let last = Number.NEGATIVE_INFINITY;
	for (const { second, victim } of deaths) {
		if (second - last > MOMENT_GAP) close();
		moment.push(victim);
		last = second;
	}
	close();
	return found;
}

/** K73 of one game: the rows of its laners by mobility and its supports by range. */
export function championDeathsOf(
	events: readonly MatchEvent[],
	picks: ReadonlyMap<string, ChampionPick>,
) {
	const roles = new Map([...picks].map(([id, pick]) => [id, pick.role]));
	const sides = new Map([...picks].map(([id, pick]) => [id, pick.side]));
	const gank = (e: MatchEvent, k: MatchEvent["kills"][number]) =>
		isGank(e, k, secondOf(e, k), roles, sides);
	const underTower = (e: MatchEvent, k: MatchEvent["kills"][number]) =>
		e.tier !== undefined && sides.get(k.victim) !== diversOf(e);
	const ganked = deathsBy(events, gank);
	const dived = deathsBy(events, underTower);
	const towerGanked = deathsBy(
		events,
		(e, k) => underTower(e, k) && gank(e, k),
	);
	const fought = fightDeaths(events);
	const laners = [...picks].filter(([, pick]) => pick.role !== "jungle");
	const supports = [...picks].filter(([, pick]) => pick.role === "support");
	return {
		mobility: laners.map(([player, { role, mobile, melee }]) => ({
			player,
			key: `${role}:${melee}`,
			group: mobile ? (1 as const) : (0 as const),
			gank: ganked.get(player) ?? 0,
			dive: dived.get(player) ?? 0,
			towerGank: towerGanked.get(player) ?? 0,
			towerOther: (dived.get(player) ?? 0) - (towerGanked.get(player) ?? 0),
		})),
		melee: supports.map(([player, { mobile, melee }]) => ({
			player,
			key: String(mobile),
			group: melee ? (1 as const) : (0 as const),
			fight: fought.get(player) ?? 0,
		})),
	};
}

/**
 * The rate ratio of the compared group's deaths per pick over the
 * reference's, over the strata with picks of both, each weighted
 * n1·n0 / (n1 + n0), as the pros' (`timeline-mobility.ts`); 1 without any.
 */
export function rateRatio(rows: readonly StratumRow[]): number {
	const strata = new Map<string, { picks: number[]; deaths: number[] }>();
	for (const { key, group, deaths } of rows) {
		const stratum = strata.get(key) ?? { picks: [0, 0], deaths: [0, 0] };
		strata.set(key, stratum);
		stratum.picks[group] = (stratum.picks[group] ?? 0) + 1;
		stratum.deaths[group] = (stratum.deaths[group] ?? 0) + deaths;
	}
	let compared = 0;
	let reference = 0;
	for (const { picks, deaths } of strata.values()) {
		const [low = 0, high = 0] = picks;
		if (low === 0 || high === 0) continue;
		const weight = (low * high) / (low + high);
		compared += (weight * (deaths[1] ?? 0)) / high;
		reference += (weight * (deaths[0] ?? 0)) / low;
	}
	return reference > 0 ? compared / reference : 1;
}

type ChampionDeaths = ReturnType<typeof championDeathsOf>;

/** K73 of a sample: the rate ratios of its laners by mobility and supports by range. */
export function championRatios(games: readonly ChampionDeaths[]) {
	const laners = games.flatMap((g) => g.mobility);
	const supports = games.flatMap((g) => g.melee);
	const of = <T extends { key: string; group: 0 | 1 }>(
		rows: readonly T[],
		deaths: (row: T) => number,
	) => rateRatio(rows.map((row) => ({ ...row, deaths: deaths(row) })));
	return {
		gank: of(laners, (row) => row.gank),
		dive: of(laners, (row) => row.dive),
		towerGank: of(laners, (row) => row.towerGank),
		towerOther: of(laners, (row) => row.towerOther),
		fight: of(supports, (row) => row.fight),
	};
}

/**
 * K73's bands: the pros' 95 % intervals of each ratio (1,703 timelines with
 * their picks, research of #1548, user 14-12; plan 45). Gank: before 14:00;
 * dive and fight: the whole game.
 */
export const K73_BANDS = {
	gank: { min: 0.79, max: 0.93 },
	dive: { min: 0.8, max: 0.91 },
	towerGank: { min: 0.81, max: 1.01 },
	towerOther: { min: 0.78, max: 0.92 },
	fight: { min: 1.32, max: 1.45 },
} as const;

/** K73's ratios, in the order of the tests and the report. */
export const K73_RATIOS = [
	"gank",
	"dive",
	"towerGank",
	"towerOther",
	"fight",
] as const;

/** What each K73 ratio compares. */
export const K73_LABELS: Record<(typeof K73_RATIOS)[number], string> = {
	gank: "gank deaths per pick, mobile over immobile laner",
	dive: "dive deaths per pick, mobile over immobile laner",
	towerGank:
		"gank deaths under the own tower per pick, mobile over immobile laner",
	towerOther:
		"other deaths under the own tower per pick, mobile over immobile laner",
	fight: "fight deaths per pick, melee over ranged support",
};
