import {
	type BracketView,
	CONTRACT_VERSION,
	type DrawView,
} from "@rift-legends/contracts";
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
	const draw = useCoreQuery<DrawView>(
		{
			v: CONTRACT_VERSION,
			kind: "competition.draw",
			sessionId,
			params: { competition, stage },
		},
		{ affectedBy: never },
	);
	const pairs = draw.data?.kind === "pairs";
	const bracket = useCoreQuery<BracketView | null>(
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
	const stages =
		overview.data.competitions.find(({ id }) => id === competition)?.stages ??
		[];
	const labels = bracketLabels(bracket.data?.matches ?? []);
	const destination = (id: string) => {
		if (!pairs) {
			const row = stages.find((row) => row.stage === id) ?? { stage: id };
			return stageLabel(t, row).stage;
		}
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
			end={end}
			onClose={onClose}
		/>
	);
}
