import type { ManagerProfile } from "@rift-legends/contracts";
import { rankOptions } from "../club-ai/decide";
import { byId } from "./awards";
import { optionsFor, type Purse, type Pursuit } from "./market-talks";

/** All lengths break the same limits. Keep the highest score per player.
 * The AI breaks ties by offer id as before, the report by player id. */
export function rankPursuits<T extends Pursuit>(
	wanted: readonly T[],
	purse: Purse,
	profile: ManagerProfile,
	tie: "offer" | "player" = "offer",
) {
	return wanted
		.map((own) => {
			const [score] = rankOptions(optionsFor(own, purse), profile);
			if (!score) throw new RangeError("No contract lengths");
			const id = tie === "offer" ? score.id : own.player.id;
			return { own, score, id };
		})
		.sort((a, b) => b.score.total - a.score.total || byId(a.id, b.id));
}
