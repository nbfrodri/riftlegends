import type { MatchContent, MatchEvent, Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { SCALE } from "../math";
import { clamp, idiv } from "../math/int";
import { creepScore } from "./creep-score";
import { damageTaken } from "./damage-taken";
import { per30, rate, share } from "./rating";
import { minuteOf } from "./state";
import { type Teams, trackPlayerStats } from "./stats";
import { visionScore, type Wards, wardsOf } from "./vision";

/** One line of `match.ended`. `participation` is per 10,000. */
export interface PlayerStats extends Wards {
	player: string;
	team: string;
	champion: string;
	kills: number;
	deaths: number;
	assists: number;
	gold: number;
	damage: number;
	participation: number;
	/** Simulated vision score of the game (wards placed and cleared). */
	vision: number;
	rating: number;
	/** CS at the end, as the last map shows it (plan 42, #1332). */
	cs: number;
	/** Estimated from the time, the rival's damage, the kind and the deaths. */
	damageTaken: number;
	/** Kills nobody assisted; absent with none. */
	soloKills?: number;
	/** His part in the first kill of the game. */
	firstBlood?: "kill" | "assist";
}

/** The kills nobody assisted by player, and who made the first one (plan 42). */
function feats(events: readonly MatchEvent[]) {
	const soloKills = new Map<string, number>();
	const firstBlood = new Map<string, "kill" | "assist">();
	for (const { killer, assists, firstBlood: first } of events.flatMap(
		({ kills }) => kills,
	)) {
		if (assists.length === 0)
			soloKills.set(killer, (soloKills.get(killer) ?? 0) + 1);
		if (!first) continue;
		firstBlood.set(killer, "kill");
		for (const helper of assists) firstBlood.set(helper, "assist");
	}
	return (player: string) => {
		const solo = soloKills.get(player);
		const first = firstBlood.get(player);
		return {
			...(solo !== undefined && { soloKills: solo }),
			...(first && { firstBlood: first }),
		};
	};
}

/** Per-player stats of a game, from its events (`match.ended`, plan 08). */
export function playerStats(
	events: readonly MatchEvent[],
	teams: Teams,
	rules: MatchContent["rules"],
	duration: number,
): PlayerStats[] {
	const stats = trackPlayerStats(teams, rules);
	for (const event of events) stats.record(event);
	const minutes = minuteOf(duration);
	// The damage of each team, for the share of every player (R3).
	const teamDamage = { blue: 0, red: 0 };
	const deaths: Record<Side, number[]> = { blue: [], red: [] };
	for (const box of stats.at(
		minutes,
		({ side }, line, _g, damage) => ({ side, damage, deaths: line.deaths }),
		duration,
	)) {
		teamDamage[box.side] += box.damage;
		deaths[box.side].push(box.deaths);
	}
	const taken = (side: Side, rival: Side) =>
		damageTaken(teams[side].kinds, deaths[side], teamDamage[rival], duration);
	const takenBy = { blue: taken("blue", "red"), red: taken("red", "blue") };
	const featsOf = feats(events);
	return stats.at(
		minutes,
		({ side, role, player }, line, gold, damage, farmGold) => {
			const { kills, deaths, assists } = line;
			const index = ROLES.indexOf(role);
			const teamKills = stats.teamKills[side];
			const participation =
				teamKills === 0
					? 0
					: clamp(idiv((kills + assists) * SCALE, teamKills), 0, SCALE);
			const contested = share(
				stats.chances[side].vision.won,
				stats.chances[side].vision.total,
			);
			const vision = visionScore(
				role,
				teams[side].vision[role],
				contested,
				duration,
			);
			return {
				player,
				team: teams[side].team,
				champion: teams[side].champions[role],
				kills,
				deaths,
				assists,
				gold,
				damage,
				participation,
				vision,
				rating: rate(role, {
					damage: share(damage, teamDamage[side]),
					kills: share(kills, teamKills),
					kp: teamKills === 0 ? null : participation,
					assists: per30(assists, duration),
					deaths: per30(deaths, duration),
					objectives: share(
						stats.chances[side].objectives.won,
						stats.chances[side].objectives.total,
					),
					pressure: share(
						stats.chances[side].pressure.won,
						stats.chances[side].pressure.total,
					),
					vision: duration <= 0 ? null : idiv(vision * 1800, duration),
				}).rating,
				cs: creepScore(role, farmGold, stats.farmPerMinute[index] ?? 0),
				damageTaken: takenBy[side][index] as number,
				...featsOf(player),
				...wardsOf(role, vision),
			};
		},
		duration,
	);
}
