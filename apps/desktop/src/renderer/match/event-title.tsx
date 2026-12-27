import type { MatchEvent } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { useTranslation } from "react-i18next";

const LANES: Partial<Record<MatchEvent["zone"], string>> = {
	"lane-top": "Top",
	"lane-mid": "Mid",
	"lane-bot": "Bot",
};

/** The last minute whose plates come from the lanes: 14:00 to 15:00 (#2028). */
const LANE_PLATES_UNTIL = 15;

/** Whether a side only took plates in its lane, before the sieges begin (#2028). */
export const isLanePlates = ({
	kind,
	minute,
}: Pick<MatchEvent, "kind" | "minute">) =>
	kind === "siege" && minute <= LANE_PLATES_UNTIL;

/**
 * The kind an event is named by: a dive the defender denied has its own
 * (plan 45, E4), and so have the plates taken before the sieges (#2028).
 */
export function namedKind(
	event: Pick<MatchEvent, "kind" | "minute" | "side" | "initiator">,
) {
	if (isLanePlates(event)) return "plates";
	return event.kind === "dive" &&
		event.initiator &&
		event.initiator !== event.side
		? "diveDenied"
		: event.kind;
}

type Titled = Pick<
	MatchEvent,
	"kind" | "minute" | "zone" | "tier" | "side" | "initiator" | "drake"
>;

/**
 * The name of an event (#1274): a tower says its tier and lane («Outer Top
 * tower», «Nexus tower»), an inhibitor its lane and a dragon its type (#911);
 * the rest, their kind.
 */
export function eventTitle(event: Titled, t: Translate): string {
	const lane = LANES[event.zone];
	if (event.kind === "tower" && event.tier === 4)
		return t("draft.match.structure.tower.4");
	if (event.kind === "tower" && lane) {
		if (event.tier === 1) return t("draft.match.structure.tower.1", { lane });
		if (event.tier === 2) return t("draft.match.structure.tower.2", { lane });
		if (event.tier === 3) return t("draft.match.structure.tower.3", { lane });
	}
	if (event.kind === "inhibitor" && lane)
		return t("draft.match.structure.inhibitor", { lane });
	if (event.kind === "dragon" && event.drake)
		return t(`draft.match.drake.title.${event.drake}`);
	return t(`draft.match.kind.${namedKind(event)}`);
}

export function EventTitle({ event }: { event: Titled }) {
	const { t } = useTranslation();
	return eventTitle(event, t);
}
