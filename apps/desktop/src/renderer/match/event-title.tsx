import type { MatchEvent } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";

const LANES: Partial<Record<MatchEvent["zone"], string>> = {
	"lane-top": "Top",
	"lane-mid": "Mid",
	"lane-bot": "Bot",
};

/**
 * The name of an event (#1274): a tower says its tier and lane («Outer Top
 * tower», «Nexus tower») and an inhibitor its lane; the rest, their kind.
 */
export function EventTitle({
	event,
}: {
	event: Pick<MatchEvent, "kind" | "zone" | "tier">;
}) {
	const { t } = useTranslation();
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
	return t(`draft.match.kind.${event.kind}`);
}
