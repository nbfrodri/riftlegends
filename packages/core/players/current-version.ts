import type { PlayerAttribute, Role } from "@rift-legends/contracts";
import { ageOn } from "@rift-legends/contracts/age";
import { PLAYER_ATTRIBUTES } from "@rift-legends/contracts/player-attributes";
import { AGE_GROUPS } from "@rift-legends/contracts/player-development";
import { SCALE } from "../math/fixed.ts";
import { roundHalfEven } from "../math/int.ts";
import {
	applyChange,
	type Development,
	type DevelopmentInput,
	developPlayer,
	POINT,
	workEthicFactors,
} from "./development.ts";
import { levelAfter } from "./level.ts";

/** A player in a past season (plan 53: legends and real free agents). */
export interface PastVersion
	extends Pick<DevelopmentInput, "peak" | "attributes" | "level"> {
	readonly role: Role;
	readonly birthDate: string;
	/** The season of these attributes. */
	readonly year: number;
	/** The last season that counts as competing; the one after still does. */
	readonly lastYear: number;
}

type Version = Pick<Development, "attributes" | "remainders" | "level">;

/** Share of the hands' decline that solo queue holds back (plan 16, L3). */
const SOLO_QUEUE_TRAINING = SCALE / 4;
/** What a year without a team wears out, a point each before the work ethic. */
const TEAM_PLAY = [
	"communication",
	"teamwork",
	"shotcalling",
	"objectiveControl",
] as const satisfies readonly PlayerAttribute[];

/**
 * A year without competing: nothing the curve would raise moves, the falls
 * stay, solo queue holds back part of the hands and team play wears out.
 */
function idleYear(input: Omit<DevelopmentInput, "trained">): Version {
	const aged = developPlayer({ ...input, trained: 0 });
	const practised = developPlayer({ ...input, trained: SOLO_QUEUE_TRAINING });
	const attributes = { ...input.attributes };
	const remainders = { ...input.remainders };
	const set = (key: PlayerAttribute, value: number, remainder: number) => {
		attributes[key] = value;
		if (remainder === 0) delete remainders[key];
		else remainders[key] = remainder;
	};
	const hands = new Set<PlayerAttribute>(AGE_GROUPS.mechanics);
	for (const key of PLAYER_ATTRIBUTES) {
		const next = hands.has(key) ? practised : aged;
		const value = next.attributes[key];
		const remainder = next.remainders[key] ?? 0;
		const change =
			(value - attributes[key]) * POINT + remainder - (remainders[key] ?? 0);
		if (change < 0) set(key, value, remainder);
	}
	const { fall } = workEthicFactors(input.attributes.workEthic);
	const loss = -roundHalfEven(POINT * fall, SCALE);
	for (const key of TEAM_PLAY) {
		const worn = applyChange(attributes[key], remainders[key] ?? 0, loss);
		set(key, worn.value, worn.remainder);
	}
	return {
		attributes,
		remainders,
		level: levelAfter(input.role, input.level, input.attributes, attributes),
	};
}

/**
 * The player in `season`, a year at a time from the past version (plan 53, C2
 * and R4). The years after the last games count as years without a team.
 */
export function currentVersion(player: PastVersion, season: number): Version {
	const { role, birthDate, peak, attributes, level, year, lastYear } = player;
	let version: Version = { attributes, remainders: {}, level };
	for (let next = year + 1; next <= season; next++) {
		const age = ageOn(birthDate, `${next}-01-01`);
		if (age === undefined) throw new Error("A past version needs a birth date");
		const input = { ...version, role, peak, age };
		const { causes: _, ...played } = developPlayer({ ...input, trained: 0 });
		version = next - 1 > lastYear ? idleYear(input) : played;
	}
	return version;
}
