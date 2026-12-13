import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import { fightsOf, roleOf, roles, teamOf } from "./timeline-stats.ts";
import { zoneAt } from "./timeline-zones.ts";
import type { GameDigest, Kill, Lane, Team } from "./timelines.ts";

// Roams of plan 45, E6 (#1400). K70 counts every kill before 14:00 in another
// lane with the killer's mid (top or bot) or support (top or mid); the ones
// with the jungler are ganks the roamer joins (D2, user 13-12). The roam
// events stand for the rest: their rate is the pros' plays without the
// jungler over the kills in that lane its roamer took no part in (D3).

type Roams = RealProPlays["roams"];
type Role = (typeof roles)[number];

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

/** The pro roams (E6): plays without the jungler by lane, and their situations. */
export function roams(games: readonly GameDigest[]): Roams {
	const situations: [number, number, number] = [0, 0, 0];
	const plays: [number, number, number] = [0, 0, 0];
	const roamers: [number, number] = [0, 0];
	const killers = noRoles();
	const victims = {
		"lane-top": noRoles(),
		"lane-mid": noRoles(),
		"lane-bot": noRoles(),
	};
	for (const game of games) {
		const momentOf = new Map<string, number>();
		const sizes: number[] = [];
		fightsOf(game.deaths).forEach((moment, index) => {
			sizes.push(moment.length);
			for (const [second, pid] of moment)
				momentOf.set(`${second}:${pid}`, index);
		});
		const played = new Set<number>();
		for (const kill of game.kills) {
			const lane = laneOf(kill);
			if (!lane) continue;
			const i = lanes.indexOf(lane);
			if (!roamersOf[lane].some((role) => involves(kill, role))) {
				situations[i] = (situations[i] ?? 0) + 1;
				continue;
			}
			const roamer = roamerOf(kill, lane);
			if (!roamer) continue;
			const [second, victim, killer] = kill;
			if (killer > 0) killers[roleOf(killer)] += 1;
			const moment = momentOf.get(`${second}:${victim}`) ?? -1;
			if ((sizes[moment] ?? 0) > 1)
				victims[`lane-${lane}`][roleOf(victim)] += 1;
			if (played.has(moment)) continue;
			played.add(moment);
			plays[i] = (plays[i] ?? 0) + 1;
			if (lane === "top") roamers[roamer === "mid" ? 0 : 1] += 1;
		}
	}
	return { situations, plays, roamers, killers, victims };
}
