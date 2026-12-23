import type { ContentSet } from "@rift-legends/contracts";
import {
	type RealContractEnds,
	realContractEnds,
} from "@rift-legends/contracts/real-contract-ends";
import contractEnds from "./real/contract-ends.json";

let loaded: RealContractEnds | undefined;

/** The known last seasons of the people of a set (plan 30, C3). */
export function contractEndsOf(
	set: ContentSet,
): Pick<RealContractEnds, "players" | "staff"> {
	if (set === "fictional") return { players: [], staff: [] };
	loaded ??= realContractEnds.parse(contractEnds);
	return loaded;
}
