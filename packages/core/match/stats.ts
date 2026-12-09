import {
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { SCALE } from "../math";
import { clamp, idiv } from "../math/int";
import type { ChampionKind } from "./champion-kind";
import { damageWeights, performance, playerDamage, teamDamage } from "./damage";
import { trackDown } from "./dead-passive";
import { farmed, paidByRole, type Slot } from "./economy";
import type { Form } from "./form";
import { per30, rate, share } from "./rating";
import { minuteOf } from "./state";
import { visionScore } from "./vision";

export type { EventFact } from "./explain";

interface SideTeam {
	readonly team: string;
	readonly players: Readonly<Record<Role, string>>;
	readonly champions: Readonly<Record<Role, string>>;
	/** The kind of each role's champion, for its share of damage (#326). */
	readonly kinds: Readonly<Record<Role, ChampionKind | null>>;
	/** The `vision` attribute (0–100) of each role's player. */
	readonly vision: Readonly<Record<Role, number>>;
	/** Each player's form of the day, for his damage (#1132). */
	readonly form: Pick<Form, "team" | "players">;
}

export interface Teams {
	readonly blue: SideTeam;
	readonly red: SideTeam;
}

/** One line of `match.ended`. `participation` is per 10,000. */
export interface PlayerStats {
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
}

const OBJECTIVES = new Set(["dragon", "herald", "baron", "elder"]);
const PRESSURE = new Set(["lane", "tower"]);
const isVisionZone = (zone: string) =>
	zone.startsWith("jungle") || zone.endsWith("-pit");

interface Chances {
	won: number;
	total: number;
}
type Contested = "objectives" | "pressure" | "vision";

const SIDES: readonly Side[] = ["blue", "red"];

interface Line {
	kills: number;
	deaths: number;
	assists: number;
}

/**
 * Records each event once. Every gold has an owner (plan 08, #347): kills and
 * assists pay who made them; lane gold and towers pay the laners; objectives
 * and the rest pay the five; the passive income goes by role farm share.
 */
export function trackPlayerStats(
	teams: Readonly<Record<Side, Pick<SideTeam, "players" | "kinds" | "form">>>,
	rules: MatchContent["rules"],
) {
	const slots = SIDES.flatMap((side) =>
		ROLES.map((role) => ({ side, role, player: teams[side].players[role] })),
	);
	const lines = new Map<string, Line>();
	const slotOf = new Map<string, Slot>();
	const sideOf = new Map<string, Side>();
	for (const { player, side, role } of slots) {
		lines.set(player, { kills: 0, deaths: 0, assists: 0 });
		sideOf.set(player, side);
		slotOf.set(player, { side, index: ROLES.indexOf(role) });
	}
	const rest = {
		blue: ROLES.map(() => 0),
		red: ROLES.map(() => 0),
	};
	const down = trackDown(slotOf, farmed(rules.economy.passive));
	const teamKills = { blue: 0, red: 0 };
	// What each side won of the objectives, top-lane and jungle contests (R3).
	const chances = Object.fromEntries(
		SIDES.map((side) => [
			side,
			Object.fromEntries(
				(["objectives", "pressure", "vision"] as const).map((k) => [
					k,
					{ won: 0, total: 0 },
				]),
			),
		]),
	) as Record<Side, Record<Contested, Chances>>;
	const contest = (kind: Contested, winner: Side) => {
		for (const side of SIDES) {
			const c = chances[side][kind];
			c.total += 1;
			if (side === winner) c.won += 1;
		}
	};
	const record = (event: MatchEvent) => {
		const winner = event.side;
		if (OBJECTIVES.has(event.kind)) contest("objectives", winner);
		if (PRESSURE.has(event.kind) && event.zone === "lane-top")
			contest("pressure", winner);
		if (isVisionZone(event.zone)) contest("vision", winner);
		const paid = paidByRole(event, slotOf, rules.economy);
		down.add(event);
		for (const side of SIDES) {
			paid[side].forEach((gold, i) => {
				rest[side][i] = (rest[side][i] as number) + gold;
			});
		}
		for (const k of event.kills) {
			// In a fight both sides can score: a kill is its killer's side's.
			teamKills[sideOf.get(k.killer) ?? winner] += 1;
			const killer = lines.get(k.killer);
			if (killer) killer.kills += 1;
			const victim = lines.get(k.victim);
			if (victim) victim.deaths += 1;
			for (const id of k.assists) {
				const helper = lines.get(id);
				if (helper) helper.assists += 1;
			}
		}
	};

	const at = <T>(
		minutes: number,
		project: (
			slot: (typeof slots)[number],
			line: Readonly<Line>,
			gold: number,
			damage: number,
		) => T,
		/** How long the game has lasted, for the damage split (#326). */
		seconds = minutes * 60,
	): T[] => {
		// The same passive income every minute, as the loop pays it.
		const farm = farmed(rules.economy.passive);
		const income = farm.map((gold) => gold * minutes);
		// What a victim does not farm while he is down (plan 08, #528).
		const lost = down.through(minutes);
		// The team's pro damage for its box score, by each player's line (#1132).
		const bySide = Object.fromEntries(
			SIDES.map((side) => {
				const own = ROLES.map(
					(role) => lines.get(teams[side].players[role]) as Line,
				);
				const box = {
					kills: teamKills[side],
					deaths: own.reduce((n, l) => n + l.deaths, 0),
					assists: own.reduce((n, l) => n + l.assists, 0),
				};
				return [
					side,
					playerDamage(
						teamDamage(seconds, box, teams[side].form.team),
						damageWeights(teams[side].kinds, seconds),
						ROLES.map((role, i) =>
							performance(role, teams[side].kinds[role], {
								kills: (own[i] as Line).kills,
								assists: (own[i] as Line).assists,
								teamKills: teamKills[side],
								form: teams[side].form.players[role],
							}),
						),
					),
				];
			}),
		) as Record<Side, number[]>;
		return slots.map((slot) => {
			const i = ROLES.indexOf(slot.role);
			const line = lines.get(slot.player) as Line;
			const gold =
				(rest[slot.side][i] as number) +
				(income[i] as number) -
				(lost[slot.side][i] as number);
			return project(slot, line, gold, bySide[slot.side][i] as number);
		});
	};

	return { record, at, teamKills, chances };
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
	for (const { side, damage } of stats.at(
		minutes,
		(slot, _l, _g, damage) => ({ side: slot.side, damage }),
		duration,
	))
		teamDamage[side] += damage;
	return stats.at(
		minutes,
		({ side, role, player }, line, gold, damage) => {
			const { kills, deaths, assists } = line;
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
			};
		},
		duration,
	);
}
