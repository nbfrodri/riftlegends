import { type MatchEvent, ROLES, type Role } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";
import { KILLS_SO_FAR, ROLE_FORM } from "../attribution/weights";
import { gameSecond } from "../player-state";
import type { MatchState } from "../state";
import { type KillTakers, killerWeights } from "./killer-weights";

/** The pros' table and shares of the kills (1,721 timelines), as `killerWeights` gives them. */
export const PRO_KILLERS = {
	kills: timelines.kills.weights.kills,
	/** Share of all the kills, in %. */
	share: (role: Role) => timelines.kills.weights.shares[role] / 100,
};

/** Who took each kill of a played game, in the order they fell, for `killerWeights`. */
export function takersOf(
	context: MatchState["context"],
	events: readonly MatchEvent[],
): KillTakers {
	const seats = new Map(
		(["blue", "red"] as const).flatMap((side, team) =>
			ROLES.map(
				(role, i) => [context[side].players[role], team * 5 + i + 1] as const,
			),
		),
	);
	return events
		.flatMap((e) =>
			e.kills.map((k) => ({
				at: gameSecond(e.minute, e.second + (k.fightSecond ?? 0)),
				seat: seats.get(k.killer) ?? 0,
			})),
		)
		.sort((a, b) => a.at - b.at)
		.map(({ seat }) => seat);
}

/**
 * The played table against the pros' (#1927), with the weights that gave it and
 * the ones a new round of the fit would use: each moved by what it missed.
 */
export function killerFit(games: readonly { readonly takers: KillTakers }[]) {
	const got = killerWeights(games.map((g) => g.takers));
	const line = (name: string, sim: number, pro: number, used: number) => ({
		name,
		sim,
		pro,
		used,
		next: (used * pro) / sim,
	});
	return {
		kills: KILLS_SO_FAR.map((used, i) =>
			line(
				`${i}${i === 7 ? " or more" : ""} kills`,
				got.kills[i] ?? 0,
				PRO_KILLERS.kills[i] ?? 0,
				used,
			),
		),
		shares: ROLES.map((role) =>
			line(
				`${role} share, %`,
				got.shares[role] * 100,
				PRO_KILLERS.share(role),
				ROLE_FORM[role],
			),
		),
	};
}
