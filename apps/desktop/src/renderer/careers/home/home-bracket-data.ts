import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { useCoreQuery } from "../../core";
import { isBracket, type Phase } from "./home-phase";
import { careerFact } from "./home-standings";

/** The bracket of the phase shown, if it is one. */
export function useHomeBracket<
	Shown extends Pick<Phase, "competition" | "stage" | "row">,
>(session: number, shown: Shown | undefined) {
	const phase = shown && isBracket(shown.row) ? shown : undefined;
	const bracket = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "competition.bracket",
			sessionId: session,
			params: {
				competition: phase?.competition ?? "",
				stage: phase?.stage ?? "",
			},
		},
		{ enabled: phase !== undefined, affectedBy: careerFact },
	);
	return {
		phase,
		data: bracket.data,
		error: bracket.error,
		isPending: phase !== undefined && bracket.isPending,
	};
}
