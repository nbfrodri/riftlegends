import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { useCoreQuery } from "../../core";
import { careerFact } from "./home-standings";

/** The players and the latest series of a team, if there is one to read. */
export const useTeamProfile = (
	sessionId: number,
	team: string | null | undefined,
) => {
	const profile = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "team.profile",
			sessionId,
			params: { team: team ?? "" },
		},
		{ affectedBy: careerFact, enabled: !!team },
	);
	return {
		data: profile.data,
		error: profile.error,
		isPending: !!team && profile.isPending,
	};
};

export type ProfileRead = ReturnType<typeof useTeamProfile>;
