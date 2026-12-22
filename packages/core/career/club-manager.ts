import type { CareerManager } from "@rift-legends/contracts";
import type { CareerState } from "./career";
import { managerReputation } from "./managers";
import { reputationView, userReputation } from "./overview";

/** Whom `career.manager` asks about: who holds a club, or one by its id. */
type Asked = { readonly team: string } | { readonly manager: string };

/**
 * The `career.manager` query (plan 52, V1; #1762): `null` for a club without a
 * manager and for one that retired.
 */
export function clubManager(
	{ career }: CareerState,
	asked: Asked,
): CareerManager | null {
	if (!career) return null;
	if ("team" in asked && asked.team === career.team && !career.sacked)
		return {
			kind: "user",
			// The first season it closed with the club, or the one in play.
			since: career.history[0]?.season ?? career.season.season?.year ?? 0,
			reputation: userReputation(career),
		};
	const manager = career.managers.find(({ id, team }) =>
		"team" in asked ? team === asked.team : id === asked.manager,
	);
	if (!manager) return null;
	const { id, nick, nationality, profile, team, since } = manager;
	return {
		kind: "ai",
		id,
		nick,
		...(nationality && { nationality }),
		profile,
		team,
		since,
		reputation: reputationView(managerReputation(manager)),
	};
}
