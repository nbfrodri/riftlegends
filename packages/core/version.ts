import { encodeFact, PLAYER_PERSONALITIES } from "@rift-legends/contracts";
import * as content from "./content/data";
import { withFictionalPersonalities } from "./content/personalities";

/**
 * Version of the simulation rules. Bump it whenever the facts produced for
 * the same seed and commands change on purpose (algorithm, RNG library,
 * scoring formulas...). Goldens are bound to it.
 */
export const SIM_VERSION = 81;

/**
 * FNV-1a over canonical JSON encoded as UTF-16 little-endian, but with
 * 16877619 as its multiplier: the standard prime is 16777619. It stays, because
 * another number changes every `content_version`, also the ones of goldens and
 * saved careers.
 */
export function contentVersionOf(data: object): number {
	const json = encodeFact(data);
	let hash = 2166136261;
	// Times that number (2^24 + 100403) mod 2^32, exact in doubles: with BigInt it
	// took most of the load of the real content.
	const addByte = (byte: number) => {
		const mixed = hash ^ byte;
		return ((mixed << 24) + mixed * 100403) | 0;
	};
	for (let i = 0; i < json.length; i++) {
		const unit = json.charCodeAt(i);
		hash = addByte(unit & 255);
		hash = addByte(unit >>> 8);
	}
	return hash >>> 0;
}

export const playerContentVersionOf = (data: object) =>
	contentVersionOf({ ...data, playerPersonalities: PLAYER_PERSONALITIES });

/** Of the fictional content, with what it derives from its data (plan 17). */
export const CONTENT_VERSION = playerContentVersionOf({
	...content,
	players: withFictionalPersonalities(content.players),
});
