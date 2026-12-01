import {
	type MatchContent,
	type Role,
	SPELLS,
	type Spell,
} from "@rift-legends/contracts";
import { realSummonersSchema } from "@rift-legends/contracts/real-summoners";
import data from "./real/summoners.json";

type SpellPair = readonly [Spell, Spell];

/**
 * Summoner spells from the game data (#622): CommunityDragon's cooldowns, the
 * same for the fictional and the real content, and the usual pair of each
 * real champion in each role from Leaguepedia. The match names spells in
 * lower case, as its other resources.
 */
const summoners = realSummonersSchema.parse(data);

const spellOf = (id: string) => id.toLowerCase() as Spell;

/** Seconds of cooldown of each spell; a spell without data fails here, never invented. */
export const spellCooldowns = Object.fromEntries(
	SPELLS.map((id) => {
		const found = summoners.spells.find((spell) => spellOf(spell.id) === id);
		if (!found) throw new Error(`No cooldown for ${id}`);
		return [id, found.cooldown];
	}),
) as MatchContent["spellCooldowns"];

/** The usual pair of each real champion by role, for its `spells` field. */
export function championSpells(): ReadonlyMap<
	string,
	Partial<Record<Role, SpellPair>>
> {
	const byChampion = new Map<string, Partial<Record<Role, SpellPair>>>();
	for (const { champion, role, spells } of summoners.pairs) {
		byChampion.set(champion, {
			...byChampion.get(champion),
			[role]: [spellOf(spells[0]), spellOf(spells[1])],
		});
	}
	return byChampion;
}
