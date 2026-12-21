import type { MatchEvent } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import type { TeamNames } from "./scoreboard";

/** Who started a fight, which its composition decides (plan 08, #355). */
export function FightStarter({
	event,
	names,
}: {
	event: Pick<MatchEvent, "kind" | "initiator">;
	names: TeamNames;
}) {
	const { t } = useTranslation();
	if (event.kind !== "fight" || !event.initiator) return null;
	return (
		<p className="text-muted">
			{t("draft.match.startedBy", { team: names[event.initiator] })}
		</p>
	);
}
