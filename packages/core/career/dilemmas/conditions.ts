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
	stepAboveAchieved: ({ nextSplit }, event) =>
		event.kind === "objectiveMet" &&
		nextSplit !== null &&
		stepAbove(nextSplit, event.placement) !== undefined,
	sackable: ({ sackable }) => sackable,
	trustLow: ({ trustLow }) => trustLow,
	wagesOverCap: ({ wages, wageCap }) => wages > wageCap,
};
