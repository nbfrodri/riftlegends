import type { Translate } from "@rift-legends/i18n";
import { eventTitle, namedKind } from "../match/event-title";
import type { GameResult } from "./result-data";

type Dispute = GameResult["disputes"][number];

const soulOf = ({ kind, drake, soul }: Dispute) =>
	kind === "dragon" && soul ? drake : undefined;

/** «Baron»; a dragon says its type, or the soul it completed (#913). */
export function disputeTitle(event: Dispute, t: Translate) {
	const soul = soulOf(event);
	return soul ? t(`draft.match.drake.soulTitle.${soul}`) : eventTitle(event, t);
}

/** «Baron for Forge»; a dragon, by its type or its soul. */
export const eventText = (event: Dispute, team: string, t: Translate) =>
	event.kind === "dragon" && event.drake
		? t("draft.match.drake.for", { name: disputeTitle(event, t), team })
		: t(`draft.result.event.${namedKind(event)}`, { team });
