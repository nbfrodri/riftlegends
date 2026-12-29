import {
	ROLES,
	type Role,
	SOLOQ_REGIONS,
	type SoloqParams,
} from "@rift-legends/contracts";
import { regionStylesSchema } from "@rift-legends/contracts/region-styles";
import { loadRealContent } from "../content/real";
import freeAgents from "../content/real/free-agents.json";
import legends from "../content/real/legends.json";
import styles from "../content/real/region-styles.json";
import secondDivisionPlayers from "../content/real/second-division-players.json";
import secondDivisionStaff from "../content/real/second-division-staff.json";
import { nickKey } from "../identity/nick";
import { regionStyleFor } from "../meta/region-style";
import { soloqRegion } from "../soloq/region";
import type { RegenRegion } from "./regens";

const regionStyles = regionStylesSchema.parse(styles);

/** Every nick of the real content, in a career or not, as `nickKey` reads it. */
export function realNicks(): Set<string> {
	const { draft, match } = loadRealContent();
	return new Set(
		[
			...[
				...draft.players,
				...secondDivisionPlayers,
				...legends.players,
				...freeAgents.players,
			].map(({ handle }) => handle),
			...[...(match.staff ?? []), ...secondDivisionStaff].map(
				({ name }) => name,
			),
			...match.teams.map(({ coach }) => coach.name),
		].map(nickKey),
	);
}

/** A region of the packaged content, all of whose players are still active. */
function realRegion(region: SoloqParams["region"]): RegenRegion {
	const { draft, match } = loadRealContent();
	const clubs = match.teams.filter(
		({ league }) => soloqRegion(league) === region,
	);
	const ids = new Set(clubs.map(({ id }) => id));
	const attributes = new Map(
		match.players.map((row) => [row.id, row.attributes]),
	);
	const players = draft.players
		.filter(({ team }) => ids.has(team))
		.map((player) => {
			const known = attributes.get(player.id);
			if (!known) throw new Error(`${player.id} has no attributes`);
			return { ...player, attributes: known };
		});
	return {
		region,
		players,
		active: Object.fromEntries(
			ROLES.map((role) => [
				role,
				players.filter((row) => row.role === role).length,
			]),
		) as Record<Role, number>,
		champions: draft.champions,
		style: regionStyleFor(regionStyles, clubs[0]?.league),
	};
}

export const realRegions = () => SOLOQ_REGIONS.map(realRegion);
