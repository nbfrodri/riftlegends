import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage, useCoreQuery } from "../../core";
import { bracketLabels } from "../bracket/bracket-labels";
import { stageLabel } from "../names";
import { useSeasonOverview, useTeams } from "../season";
import { type CeremonyEnd, DrawCeremony } from "./draw-ceremony";

// The ceremony of one stage's draw, read from the season's core session with
// `competition.draw` (#711). The advance (#715) and «Ver sorteo» in the hub
// (#716) mount it; the draw never changes once known, so no fact refreshes it.

const never = () => false;

export function StageDrawCeremony({
	sessionId,
	competition,
	stage,
	end,
	onClose,
}: {
	sessionId: number;
	competition: string;
	stage: string;
	end: CeremonyEnd;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const team = useTeams(sessionId);
	const overview = useSeasonOverview(sessionId);
	const draw = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "competition.draw",
			sessionId,
			params: { competition, stage },
		},
		{ affectedBy: never },
	);
	const pairs = draw.data?.kind === "pairs";
	const bracket = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "competition.bracket",
			sessionId,
			params: { competition, stage: draw.data?.stage ?? stage },
		},
		{ affectedBy: never, enabled: pairs },
	);
	const error = draw.error ?? bracket.error ?? overview.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (!draw.data || !overview.data || (pairs && bracket.data === undefined))
		return null;
	const event = overview.data.competitions.find(({ id }) => id === competition);
	const stages = event?.stages ?? [];
	// Worlds has three draws: the title names the stage of this one (#825).
	const owner = stages.find((row) => row.stage === draw.data?.stage);
	const stageTitle =
		owner && (event?.draws.length ?? 0) > 1
			? stageLabel(t, owner).stage
			: undefined;
	// Round 1 of a Swiss: drawn from pots into series with no bracket (#717).
	const swiss = owner?.play === "swiss";
	const labels = bracketLabels(bracket.data?.matches ?? []);
	const destination = (id: string) => {
		if (!pairs) {
			const row = stages.find((row) => row.stage === id) ?? { stage: id };
			return stageLabel(t, row).stage;
		}
		if (swiss)
			return t("competition.ceremony.series", {
				round: t("competition.bracket.round.round", { n: 1 }),
				n: (draw.data?.destinations.findIndex((row) => row.id === id) ?? 0) + 1,
			});
		const label = labels.get(id);
		if (!label) return id;
		const round = t(label.round.key, label.round.params);
		return label.index === null
			? round
			: t("competition.ceremony.series", { round, n: label.index });
	};
	return (
		<DrawCeremony
			competition={competition}
			draw={draw.data}
			names={{ team, destination }}
			pots={swiss}
			stage={stageTitle}
			end={end}
			onClose={onClose}
		/>
	);
}
