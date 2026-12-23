import {
	CONTRACT_VERSION,
	HONOUR_EVENTS,
	type PastHonours,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { useCoreQuery } from "../core";
import { StatsError } from "./stats-error";

/** A title and the awards of a competition are given when it ends. */
const finished = (fact: CoreFact) => fact.type === "competition.stageFinished";

/**
 * «Honours» on the player card in a career (plan 27, R2 and R3): the titles of
 * both, those from before the career and those of the career apart.
 */
export function PlayerHonours({
	sessionId,
	player,
}: {
	sessionId: number;
	player: string;
}) {
	const { t } = useTranslation();
	const headingId = useId();
	const { data, error, refetch } = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.playerHonours",
			sessionId,
			params: { player },
		},
		{ affectedBy: finished },
	);
	return (
		<section
			aria-labelledby={headingId}
			className="mt-[clamp(6px,1.2vh,14px)] flex flex-wrap items-baseline gap-x-[clamp(14px,1.6vw,28px)] gap-y-1 text-[clamp(14px,2.2vh,19px)]"
		>
			<h3
				id={headingId}
				className="font-bold text-action uppercase tracking-wide"
			>
				{t("player.honours.title")}
			</h3>
			{error && <StatsError error={error} refetch={refetch} />}
			{data === undefined && !error && (
				<span className="text-muted">{t("draft.loading")}</span>
			)}
			{data && (
				<>
					<strong>
						{t("player.honours.total", {
							count:
								data.career.titles.length + (data.real?.titles.length ?? 0),
						})}
					</strong>
					{data.real ? (
						<Titles
							label={t("player.honours.before")}
							past={data.real}
							source={t("stats.source")}
						/>
					) : (
						<span className="text-muted">{t("player.honours.unknown")}</span>
					)}
					<Titles label={t("player.honours.during")} past={data.career} />
				</>
			)}
		</section>
	);
}

/** The titles of one part by event, with its lost finals and awards in the tooltip. */
function Titles({
	label,
	past: { titles, lostFinals, awards },
	source,
}: {
	label: string;
	past: PastHonours;
	source?: string;
}) {
	const { t, i18n } = useTranslation();
	const labelId = useId();
	const counts = HONOUR_EVENTS.flatMap((event) => {
		const count = titles.filter((title) => title.event === event).length;
		return count ? [t(`player.honours.event.${event}`, { count })] : [];
	});
	const rest = t("player.honours.rest", {
		finals: lostFinals.length,
		awards: awards.length,
	});
	return (
		<Tooltip
			focusable
			heading={label}
			content={source ? `${rest} ${source}` : rest}
		>
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields. */}
			<span role="group" aria-labelledby={labelId}>
				<span id={labelId} className="me-2 text-muted">
					{label}
				</span>
				<span>
					{counts.length
						? new Intl.ListFormat(i18n.language).format(counts)
						: t("player.honours.none")}
				</span>
			</span>
		</Tooltip>
	);
}
