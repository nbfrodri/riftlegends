import type { MatchEvent } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { DrakeIcon } from "../assets/drake-icon";
import { feedLine } from "./classes";
import { completesSoul, type DrakesTaken } from "./drake-causes";

/** «Alma infernal para T1», under the dragon that completes it (O17, #913). */
export function SoulNote({
	event,
	drakes,
	team,
}: {
	event: MatchEvent;
	/** The dragons each side had when the event began. */
	drakes: DrakesTaken;
	team: string;
}) {
	const { t } = useTranslation();
	const { drake } = event;
	if (!drake || !completesSoul(event, drakes)) return null;
	return (
		<p
			className={`flex items-center gap-1.5 font-bold text-(--side) ${feedLine}`}
		>
			<DrakeIcon drake={drake} />
			<span>
				{t("draft.match.drake.for", {
					name: t(`draft.match.drake.soulTitle.${drake}`),
					team,
				})}
			</span>
		</p>
	);
}
