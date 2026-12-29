import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import {
	CHAMPION_KINDS,
	type ChampionKind,
	championKind,
} from "../../packages/core/pipeline.ts";
import { fightsOf, roleOf, roles, teamOf } from "./timeline-stats.ts";
import { zoneAt } from "./timeline-zones.ts";
import type {
	GameDigest,
	Kill,
	Lane,
	Team,
	TimelineGame,
} from "./timelines.ts";

// Roams of plan 45, E6 (#1400). K70 counts every kill before 14:00 in another
// lane with the killer's mid (top or bot) or support (top or mid); the ones
// with the jungler are ganks the roamer joins (D2, user 13-12). The roam
// events stand for the rest: their rate is the pros' plays without the
// jungler over the kills in that lane its roamer took no part in (D3).

type Roams = RealProPlays["roams"];
type Role = (typeof roles)[number];
type Roamer = keyof Roams["kinds"];
type Rates = Roams["kinds"]["mid"];

/** The kind of each team's mid and support in one game, when its picks are known. */
export type RoamerKinds = Readonly<
	Record<Team, Readonly<Record<Roamer, ChampionKind | null>>>
>;

/** What a champion's kind needs from `champions.json`. */
export type RoamChampion = NonNullable<Parameters<typeof championKind>[0]>;

/**
 * Fewer team-games than this and a kind keeps the role's rate, as the kill
 * shares by kind (`MIN_LINES` of the core's `champion-kind.ts`).
 */
const minTeamGames = 100;

const from = 2 * 60;
const laningEnd = 14 * 60;
const lanes: readonly Lane[] = ["top", "mid", "bot"];
/** Who leaves his lane to roam into each lane: the mid before the support. */
const roamersOf: Readonly<Record<Lane, readonly Role[]>> = {
	top: ["mid", "support"],
	mid: ["support"],
	bot: ["mid"],
};

const noRoles = () => ({ top: 0, jungle: 0, mid: 0, bot: 0, support: 0 });

/** Whether the killer's team took part in `kill` through its player in `role`. */
function involves([, victim, killer, assists]: Kill, role: Role) {
	const team: Team = teamOf(victim) === 100 ? 200 : 100;
	const player = roles.indexOf(role) + (team === 100 ? 1 : 6);
	return killer === player || assists.includes(player);
}

/** The lane of a kill from 2:00 to 14:00, if it fell in one. */
function laneOf(kill: Kill): Lane | undefined {
	const [second, , , , x, y] = kill;
	if (second < from || second >= laningEnd) return undefined;
	const zone = zoneAt(x, y);
	return lanes.find((lane) => zone === `lane-${lane}`);
}

/** The roamer of a roam kill without the jungler, if it is one. */
function roamerOf(kill: Kill, lane: Lane): Role | undefined {
	if (involves(kill, "jungle")) return undefined;
	return roamersOf[lane].find((role) => involves(kill, role));
}

/**
 * The kind of each team's mid and support in each timeline game, from its
 * picks in the league snapshots (LPL has none); undefined for a game the
 * snapshots lack.
 */
export function roamerKindsOf(
	games: readonly Pick<TimelineGame, "id">[],
	snapshots: readonly RealSnapshot[],
	champions: ReadonlyMap<string, RoamChampion>,
): (RoamerKinds | undefined)[] {
	const known = new Map(
		snapshots.flatMap(({ games: played }) =>
			played.map((game) => [game.id, game] as const),
		),
	);
	return games.map(({ id }) => {
		const game = known.get(id);
		if (!game) return undefined;
		const kindsOf = (side: "blue" | "red") => {
			const team = game.teams.find((entry) => entry.side === side)?.id;
			const kind = (role: Roamer) => {
				const line = game.lines.find(
					(entry) => entry.team === team && entry.role === role,
				);
				const champion = line?.champion;
				return championKind(champion ? champions.get(champion) : undefined);
			};
			return { mid: kind("mid"), support: kind("support") };
		};
		return { 100: kindsOf("blue"), 200: kindsOf("red") };
	});
}

/** Each kind's rate of plays per team-game over the role's, per 100. */
function ratesOf(
	plays: readonly number[],
	teamGames: readonly number[],
): Rates {
	const all = plays.reduce((a, b) => a + b, 0);
	const lines = teamGames.reduce((a, b) => a + b, 0);
	const rates = CHAMPION_KINDS.map((_, i) => {
		const own = teamGames[i] ?? 0;
		if (own < minTeamGames || all === 0) return 100;
		return Math.round((((plays[i] ?? 0) / own) * lines * 100) / all);
	});
	const [a = 100, b = 100, c = 100, d = 100, e = 100, f = 100] = rates;
	return [a, b, c, d, e, f];
}

function indexMoments(game: GameDigest) {
	const momentOf = new Map<string, number>();
	const sizes: number[] = [];
	fightsOf(game.deaths).forEach((moment, at) => {
		sizes.push(moment.length);
		for (const [second, pid] of moment) momentOf.set(`${second}:${pid}`, at);
	});
	return { momentOf, sizes };
}

/**
 * The pro roams (E6): plays without the jungler by lane, their situations,
 * and by the kind of the roamer in the games whose picks are known.
 */
export function roams(
	games: readonly GameDigest[],
	kinds: readonly (RoamerKinds | undefined)[] = [],
): Roams {
	const zero = () => CHAMPION_KINDS.map(() => 0);
	const byKind = {
		mid: { plays: zero(), teamGames: zero() },
		support: { plays: zero(), teamGames: zero() },
	};
	const count = (game: number, team: Team, roamer: Roamer, plays: boolean) => {
		const kind = kinds[game]?.[team][roamer];
		if (!kind) return;
		const cells = byKind[roamer][plays ? "plays" : "teamGames"];
		const i = CHAMPION_KINDS.indexOf(kind);
		cells[i] = (cells[i] ?? 0) + 1;
	};
	const situations: [number, number, number] = [0, 0, 0];
	const plays: [number, number, number] = [0, 0, 0];
	const roamers: [number, number] = [0, 0];
	const killers = noRoles();
	const victims = {
		"lane-top": noRoles(),
		"lane-mid": noRoles(),
		"lane-bot": noRoles(),
	};
	function playOf(kill: Kill) {
		const lane = laneOf(kill);
		if (!lane) return;
		if (!roamersOf[lane].some((role) => involves(kill, role))) {
			const i = lanes.indexOf(lane);
			situations[i] = (situations[i] ?? 0) + 1;
			return;
		}
		const roamer = roamerOf(kill, lane);
		return roamer && { lane, roamer };
	}

	function recordKill(
		kill: Kill,
		lane: Lane,
		momentOf: Map<string, number>,
		sizes: number[],
	) {
		const [second, victim, killer] = kill;
		if (killer > 0) killers[roleOf(killer)] += 1;
		const moment = momentOf.get(`${second}:${victim}`) ?? -1;
		if ((sizes[moment] ?? 0) > 1) victims[`lane-${lane}`][roleOf(victim)] += 1;
		return moment;
	}

	function countTeamGames(index: number) {
		for (const team of [100, 200] as const)
			for (const roamer of ["mid", "support"] as const)
				count(index, team, roamer, false);
	}

	function recordPlay(index: number, lane: Lane, roamer: Role, victim: number) {
		const i = lanes.indexOf(lane);
		plays[i] = (plays[i] ?? 0) + 1;
		if (lane === "top") roamers[roamer === "mid" ? 0 : 1] += 1;
		if (roamer === "mid" || roamer === "support")
			count(index, teamOf(victim) === 100 ? 200 : 100, roamer, true);
	}

	for (const [index, game] of games.entries()) {
		countTeamGames(index);
		const { momentOf, sizes } = indexMoments(game);
		const played = new Set<number>();
		for (const kill of game.kills) {
			const play = playOf(kill);
			if (!play) continue;
			const { lane, roamer } = play;
			const moment = recordKill(kill, lane, momentOf, sizes);
			if (played.has(moment)) continue;
			played.add(moment);
			recordPlay(index, lane, roamer, kill[1]);
		}
	}
	const rates = (roamer: Roamer) =>
		ratesOf(byKind[roamer].plays, byKind[roamer].teamGames);
	return {
		situations,
		plays,
		roamers,
		killers,
		victims,
		kinds: { mid: rates("mid"), support: rates("support") },
	};
}
