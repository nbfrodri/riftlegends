import {
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import type { ChampionKind } from "./champion-kind";
import { damageWeights, performance, playerDamage, teamDamage } from "./damage";
import { trackDown } from "./dead-passive";
import { farmed, laneFarmByRole, paidByRole, type Slot } from "./economy";
import type { Form } from "./form";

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
	readonly form: Form;
}

export interface Teams {
	readonly blue: SideTeam;
	readonly red: SideTeam;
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
	// What lane trades paid each laner beyond kills: farm, for the CS (#1174).
	const laneFarm = {
		blue: ROLES.map(() => 0),
		red: ROLES.map(() => 0),
	};
	// The same passive income every minute, as the loop pays it.
	const farmPerMinute = farmed(rules.economy.passive);
	const down = trackDown(slotOf, farmPerMinute);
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
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	const record = (event: MatchEvent) => {
		const winner = event.side;
		if (OBJECTIVES.has(event.kind)) contest("objectives", winner);
		if (PRESSURE.has(event.kind) && event.zone === "lane-top")
			contest("pressure", winner);
		if (isVisionZone(event.zone)) contest("vision", winner);
		const paid = paidByRole(event, slotOf, rules.economy);
		const farmedInLane = laneFarmByRole(event, rules.economy);
		down.add(event);
		for (const side of SIDES) {
			paid[side].forEach((gold, i) => {
				rest[side][i] = (rest[side][i] as number) + gold;
			});
			farmedInLane[side].forEach((gold, i) => {
				laneFarm[side][i] = (laneFarm[side][i] as number) + gold;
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
			/**
			 * Gold farmed through `seconds`: the role's passive income while up
			 * and lane trades (#1174).
			 */
			farmGold: number,
		) => T,
		/** How long the game has lasted, for the damage split (#326). */
		seconds = minutes * 60,
	): T[] => {
		const income = farmPerMinute.map((gold) => gold * minutes);
		// What a victim does not farm while he is down (plan 08, #528).
		const lost = down.through(minutes);
		// The economy pays the whole last minute; the farm counts what was played.
		const unplayed = down.upIn(seconds, minutes * 60);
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
			const passive = (income[i] as number) - (lost[slot.side][i] as number);
			return project(
				slot,
				line,
				(rest[slot.side][i] as number) + passive,
				bySide[slot.side][i] as number,
				passive +
					(laneFarm[slot.side][i] as number) -
					(unplayed[slot.side][i] as number),
			);
		});
	};

	return { record, at, teamKills, chances, farmPerMinute };
}
