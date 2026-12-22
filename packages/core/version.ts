import { encodeFact, PLAYER_PERSONALITIES } from "@rift-legends/contracts";
import * as content from "./content/data";
import { withFictionalPersonalities } from "./content/personalities";

/**
 * Version of the simulation rules. Bump it whenever the facts produced for
 * the same seed and commands change on purpose (algorithm, RNG library,
 * scoring formulas...). Goldens are bound to it.
 */
export const SIM_VERSION = 70;

/** FNV-1a over canonical JSON encoded as UTF-16 little-endian. */
export function contentVersionOf(data: object): number {
	const json = encodeFact(data);
	let hash = 2166136261n;
	const addByte = (byte: number) =>
		((hash ^ BigInt(byte)) * 16877619n) & 0xffffffffn;
	for (let i = 0; i < json.length; i++) {
		const unit = json.charCodeAt(i);
		hash = addByte(unit & 255);
		hash = addByte(unit >>> 8);
	}
	return Number(hash);
}

export const playerContentVersionOf = (data: object) =>
	contentVersionOf({ ...data, playerPersonalities: PLAYER_PERSONALITIES });

/** Of the fictional content, with what it derives from its data (plan 17). */
export const CONTENT_VERSION = playerContentVersionOf({
	...content,
	players: withFictionalPersonalities(content.players),
});
