import {
	type ManagerProfile,
	playerId,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import { lineupsOf } from "../content/content-index";
import { roundHalfEven } from "../math/int";
import type { MarketPlayer, MarketState } from "./market-people";

// The squads as the AI clubs read them to look for players (plan 17, M1;
// #1619): who plays, who is free and what each club lacks.

export interface Squad {
	readonly team: string;
	readonly starters: ReadonlyMap<Role, MarketPlayer>;
	/** Mean level of the starters, as the user sees a team's. */
	readonly level: number;
}

/** A position a club wants someone for. */
export interface Gap {
	readonly role: Role;
	/** Who plays it now, below the squad; nobody in a vacancy. */
	readonly starter: MarketPlayer | null;
}

export interface Squads {
	readonly clubs: ReadonlyMap<string, Squad>;
	/** Everyone a club can sign for a position, wherever they are. */
	readonly byRole: ReadonlyMap<Role, readonly MarketPlayer[]>;
	/** The players of a club who do not start, the weakest first. */
	readonly sparesOf: (team: string) => readonly MarketPlayer[];
	/** Whoever else plays his position in his club. */
	readonly matesOf: (player: MarketPlayer) => readonly MarketPlayer[];
	/** Who starts in his club once he leaves, if it is not who already did. */
	readonly successorOf: (player: MarketPlayer) => MarketPlayer | undefined;
	/** Whether he would start in `team`: until #1705 a club does not choose. */
	readonly wouldStart: (player: MarketPlayer, team: string) => boolean;
}

/** From this many points below its squad, a position is weak (M1). */
const WEAK_POINTS = 5;

const slot = (team: string, role: Role) => `${team}/${role}`;

export const everyone = ({ content }: MarketState["season"]) =>
	content.roster?.players ?? content.content.players;

const known = new WeakMap<MarketState["season"], Squads>();

/** The squads of a season, worked out once for each of its rosters. */
export function squadsOf(state: MarketState): Squads {
	const squads = known.get(state.season) ?? readSquads(state);
	known.set(state.season, squads);
	return squads;
}

function readSquads({ career, season }: MarketState): Squads {
	const staff = new Set(
		career.contracts.flatMap((contract) =>
			"staff" in contract && contract.untilSeason >= season.year
				? [String(contract.staff)]
				: [],
		),
	);
	const players = everyone(season).map((player) => ({
		...player,
		id: playerId.parse(player.id),
	}));
	// Who starts depends on the order and the flags of the original content.
	const original = new Map(
		career.content.content.players.map((player, order) => [
			player.id,
			{ order, sub: player.sub },
		]),
	);
	const inOrder = (own: readonly MarketPlayer[], team: string) =>
		own
			.map(({ id, role }) => ({ id, role, team, ...original.get(id) }))
			.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
	const bySlot = new Map<string, MarketPlayer[]>();
	const byRole = new Map<Role, MarketPlayer[]>(ROLES.map((r) => [r, []]));
	for (const player of players) {
		// Nobody can sign whoever works as staff (plan 30, #1804).
		if (!staff.has(player.id)) byRole.get(player.role)?.push(player);
		if (player.team === null) continue;
		const key = slot(player.team, player.role);
		bySlot.set(key, [...(bySlot.get(key) ?? []), player]);
	}
	const inSlot = (team: string, role: Role) =>
		bySlot.get(slot(team, role)) ?? [];
	const starterOf = (own: readonly MarketPlayer[], team: string, role: Role) =>
		lineupsOf(inOrder(own, team)).get(team)?.get(role)?.id;
	const clubs = new Map(
		[...season.graph.teams.keys()].map((team): [string, Squad] => {
			const starters = new Map(
				ROLES.flatMap((role) => {
					const own = inSlot(team, role);
					const id = starterOf(own, team, role);
					const starter = own.find((player) => player.id === id);
					return starter ? [[role, starter] as const] : [];
				}),
			);
			const levels = [...starters.values()].map(({ level }) => level);
			const sum = levels.reduce((total, level) => total + level, 0);
			const level = levels.length ? roundHalfEven(sum, levels.length) : 0;
			return [team, { team, starters, level }];
		}),
	);
	const matesOf = ({ id, team, role }: MarketPlayer) =>
		team === null ? [] : inSlot(team, role).filter((mate) => mate.id !== id);
	return {
		clubs,
		byRole,
		sparesOf: (team) =>
			ROLES.flatMap((role) =>
				inSlot(team, role).filter(
					({ id }) => clubs.get(team)?.starters.get(role)?.id !== id,
				),
			).sort((a, b) => a.level - b.level || (a.id < b.id ? -1 : 1)),
		matesOf,
		successorOf: (player) => {
			const { id, team, role } = player;
			if (team === null || clubs.get(team)?.starters.get(role)?.id !== id)
				return undefined;
			const mates = matesOf(player);
			const next = starterOf(mates, team, role);
			return mates.find((mate) => mate.id === next);
		},
		wouldStart: (player, team) =>
			starterOf([...inSlot(team, player.role), player], team, player.role) ===
			player.id,
	};
}

export const vacanciesOf = ({ starters }: Squad): Gap[] =>
	ROLES.filter((role) => !starters.has(role)).map((role) => ({
		role,
		starter: null,
	}));

/** Whether a starter of `level` is well below his squad. */
const isWeak = (level: number, squad: Pick<Squad, "level">) =>
	level <= squad.level - WEAK_POINTS;

/** What the club needs, the most urgent first: vacancies and weak positions. */
export function gapsOf(squad: Squad): Gap[] {
	const weak = [...squad.starters]
		.filter(([, { level }]) => isWeak(level, squad))
		.sort(([, a], [, b]) => a.level - b.level)
		.map(([role, starter]) => ({ role, starter }));
	return [...vacanciesOf(squad), ...weak];
}

/** The profile of whoever manages the club; Steady while nobody does. */
export const profileOf = (
	{ career }: MarketState,
	club: string,
): ManagerProfile =>
	career.managers.find(({ team }) => team === club)?.profile ?? "steady";
