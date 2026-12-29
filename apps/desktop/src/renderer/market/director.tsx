import type {
	DirectorLimits,
	MarketDirector,
	StaffId,
} from "@rift-legends/contracts";
import { useCareerSession } from "../careers/career-session";
import type { SeasonCommand } from "../careers/season-command";
import { useContentDatabase } from "../competition/season";
import { useMarketDirector, useMarketOverview } from "./market-data";

// The user's sporting director as the screens tell it (plan 30, U4; #1621).

/** The name of anybody of the staff, by their id. */
export function useStaffName() {
	const { data } = useContentDatabase(useCareerSession()?.session ?? 0);
	return (id: StaffId) =>
		data?.staff?.members.find((member) => member.id === id)?.name ?? id;
}

export function useDirector() {
	const { data } = useMarketDirector();
	const limits = useMarketOverview().data?.limits;
	const nameOf = useStaffName();
	const { director = null } = data ?? {};
	return {
		view: data ?? undefined,
		director: director && { ...director, name: nameOf(director.person) },
		/** What the club can still pay, where no limit is the same as this. */
		most: {
			fee: Math.max(0, limits?.transfers ?? 0),
			salary: Math.max(0, limits?.wageLimit.left ?? 0),
		},
	};
}

/** The command that changes the instructions; none if they are the same. */
export function instructCommand(
	{ limits }: MarketDirector,
	next: DirectorLimits,
): SeasonCommand[] {
	const isSame = (["maxSalary", "maxFee", "years"] as const).every(
		(key) => limits[key] === next[key],
	);
	return isSame ? [] : [{ kind: "market.instruct", payload: next }];
}
