import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import { fightGap, fightsOf, teamOf } from "./timeline-stats.ts";
import { diveKill, diverDeath, inLane, isGank } from "./timeline-variety.ts";
import { zoneAt } from "./timeline-zones.ts";
import type { GameDigest, Kill, Lane, Team } from "./timelines.ts";

// Dives of plan 45, E4 (#1398). A dive kill is a kill next to a standing
// outer or inner tower of the victim's side; a diver's death, one next to the
// killer's with the tower hitting the victim (K68). The user approved on 11-12
// that the simulation's dive plays are only those without the attacker's
// jungler and outside a fight, and that its other kills are marked under a
// tower at the pros' shares by kind of play.

type Dives = RealProPlays["dives"];
type Kind = keyof Dives["under"];
type Moment = GameDigest["deaths"];

/** Dive plays count from 2:00, and before or from 14:00. */
const from = 2 * 60;
const laningEnd = 14 * 60;
const lanes = ["top", "mid", "bot"] as const;
const teams = [100, 200] as const;
/** The innermost tower that makes a dive: the inner one. */
const innerTier = 2;
const junglerOf: Record<Team, number> = { 100: 2, 200: 7 };

const other = (team: Team): Team => (team === 100 ? 200 : 100);

/** Whether `team` has its outer or inner tower up in one of `inLanes` at `second`. */
function towerUp(
	game: GameDigest,
	team: Team,
	inLanes: readonly Lane[],
	second: number,
) {
	return inLanes.some(
		(lane) =>
			!game.turrets.some(
				([fell, owner, at, tier]) =>
					owner === team && at === lane && tier === innerTier && fell <= second,
			),
	);
}

/** The lanes of a kill's place: its own, or all of them off the lanes. */
function lanesOf([, , , , x, y]: Kill): readonly Lane[] {
	const zone = zoneAt(x, y);
	return zone === "lane-top" || zone === "lane-mid" || zone === "lane-bot"
		? [zone.slice(5) as Lane]
		: lanes;
}

/** Whether the diving side's jungler took part: in the kill, or as the diver who died. */
function withJungler(kill: Kill, dive: boolean) {
	const [, victim, killer, assists] = kill;
	if (!dive) return victim === junglerOf[teamOf(victim)];
	const jungler = junglerOf[other(teamOf(victim))];
	return killer === jungler || assists.includes(jungler);
}

const key = ([second, victim]: readonly [number, number, ...unknown[]]) =>
	`${second}:${victim}`;

/**
 * A game's dive plays: dive kills and divers' deaths 15 s or less apart,
 * with no help from the diving side's jungler and nobody else dying in their
 * moments. Each says how many of each it had.
 */
function playsOf(game: GameDigest, momentOf: (kill: Kill) => Moment) {
	const marked = game.kills
		.map((kill) => ({ kill, dive: diveKill(game, kill) }))
		.filter(({ kill, dive }) => dive || diverDeath(game, kill))
		.sort((a, b) => a.kill[0] - b.kill[0]);
	const groups: (typeof marked)[] = [];
	for (const each of marked) {
		const current = groups.at(-1);
		const last = current?.at(-1);
		if (current && last && each.kill[0] - last.kill[0] <= fightGap)
			current.push(each);
		else groups.push([each]);
	}
	return groups
		.filter((group) => {
			const own = new Set(group.map(({ kill }) => key(kill)));
			return (
				!group.some(({ kill, dive }) => withJungler(kill, dive)) &&
				group.every(({ kill }) =>
					momentOf(kill).every((death) => own.has(key(death))),
				)
			);
		})
		.map((group) => ({
			first: group[0]?.kill[0] ?? 0,
			kills: group.map(({ kill }) => kill),
			won: group.filter(({ dive }) => dive).length,
			lost: group.filter(({ dive }) => !dive).length,
		}));
}

/** The kind of play of a kill off the dive plays, by its time and its moment. */
function kindOf(game: GameDigest, kill: Kill, moment: Moment): Kind {
	if (kill[0] >= laningEnd) return moment.length === 1 ? "hunt" : "fight";
	if (isGank(kill)) return "gank";
	return moment.length >= 2 && !inLane(game, moment) ? "earlyFight" : "lane";
}

/** Seconds a team's lane stood with its outer or inner tower, before and from 14:00. */
function standing(game: GameDigest, seconds: [number, number]) {
	for (const team of teams)
		for (const lane of lanes) {
			const fell =
				game.turrets.find(
					([, owner, at, tier]) =>
						owner === team && at === lane && tier === innerTier,
				)?.[0] ?? game.end;
			const until = Math.min(fell, game.end);
			seconds[0] += Math.max(0, Math.min(until, laningEnd) - from);
			seconds[1] += Math.max(0, until - laningEnd);
		}
}

function countPlays(
	game: GameDigest,
	momentOf: (kill: Kill) => Moment,
	rate: Dives["rate"],
	outcomes: Dives["outcomes"],
) {
	const inPlays = new Set<string>();
	for (const play of playsOf(game, momentOf)) {
		for (const kill of play.kills) inPlays.add(key(kill));
		if (play.first < from) continue;
		rate[play.first < laningEnd ? 0 : 1][0]++;
		outcomes[play.lost === 0 ? 0 : play.won === 0 ? 2 : 1]++;
	}
	return inPlays;
}

function countUnderTower(
	game: GameDigest,
	momentOf: (kill: Kill) => Moment,
	inPlays: Set<string>,
	under: Dives["under"],
) {
	for (const kill of game.kills) {
		if (inPlays.has(key(kill))) continue;
		const moment = momentOf(kill);
		const counts = under[kindOf(game, kill, moment)];
		if (diveKill(game, kill)) counts[0]++;
		const victims = teamOf(kill[1]);
		const lost = (team: Team) =>
			moment.filter(([, pid]) => teamOf(pid) === team).length;
		if (
			lost(victims) >= lost(other(victims)) &&
			towerUp(game, victims, lanesOf(kill), kill[0])
		)
			counts[1]++;
	}
}

/** The pro dives (E4): their rate by phase, their outcomes and the kills under a tower. */
export function dives(games: readonly GameDigest[]): Dives {
	const rate: Dives["rate"] = [
		[0, 0],
		[0, 0],
	];
	const outcomes: Dives["outcomes"] = [0, 0, 0];
	const under: Dives["under"] = {
		gank: [0, 0],
		lane: [0, 0],
		earlyFight: [0, 0],
		hunt: [0, 0],
		fight: [0, 0],
	};
	for (const game of games) {
		const seconds: [number, number] = [0, 0];
		standing(game, seconds);
		rate[0][1] += seconds[0];
		rate[1][1] += seconds[1];
		const moments = fightsOf(game.deaths);
		const momentOf = (kill: Kill) =>
			moments.find((moment) =>
				moment.some((death) => key(death) === key(kill)),
			) ?? [[kill[0], kill[1]]];
		const inPlays = countPlays(game, momentOf, rate, outcomes);
		countUnderTower(game, momentOf, inPlays, under);
	}
	return { rate, outcomes, under };
}
