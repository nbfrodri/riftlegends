import { stepAbove } from "./ladder";
import type { ClubEvent, ClubNow, Condition } from "./shape";

/** The closed list of conditions, each a question on the club and the event. */
export const CONDITIONS: Readonly<
	Record<Condition, (club: ClubNow, event: ClubEvent) => boolean>
> = {
	betterThanAsked: (_, event) => {
		if (event.kind !== "objectiveMet") return false;
		const harder = stepAbove(event.asked);
		return harder !== undefined && event.placement <= harder.place;
	},
	splitLeft: ({ nextSplit }) => nextSplit !== null,
	stepAbove: ({ nextSplit }) =>
		nextSplit !== null && stepAbove(nextSplit) !== undefined,
	inDanger: ({ inDanger }) => inDanger,
	wagesOverCap: ({ wages, wageCap }) => wages > wageCap,
};
