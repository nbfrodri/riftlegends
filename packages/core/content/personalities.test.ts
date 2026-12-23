import { PLAYER_PERSONALITY_IDS } from "@rift-legends/contracts";
import fc from "fast-check";
import { expect, it } from "vitest";
import { withoutPersonality } from "./personalities";

it("plan 17 C4: taking a personality out leaves the player as before it", () => {
	const traits = fc.uniqueArray(fc.constantFrom("lanes", "vision", "nature"), {
		minLength: 1,
	});
	const before = fc.record(
		{ id: fc.string(), estimated: traits },
		{ requiredKeys: ["id"], noNullPrototype: true },
	);
	fc.assert(
		fc.property(
			before,
			fc.constantFrom(...PLAYER_PERSONALITY_IDS),
			(player, personality) => {
				const estimated = [...(player.estimated ?? []), "personality"];
				expect(
					withoutPersonality({ ...player, personality, estimated }),
				).toStrictEqual(player);
			},
		),
	);
});
