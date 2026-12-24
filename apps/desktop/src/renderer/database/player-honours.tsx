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
	const titlesOf = useTitles();
	return (
		<section
			aria-labelledby={headingId}
			className="mt-[clamp(6px,1.2vh,14px)] flex flex-wrap items-baseline gap-x-[clamp(14px,1.6vw,20px)] text-[clamp(14px,2.1vh,17px)]"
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
						{titlesOf([...(data.real?.titles ?? []), ...data.career.titles])}
					</strong>
					{data.real ? (
						<Part
							label={t("player.honours.before")}
							past={data.real}
							source={t("stats.source")}
						/>
					) : (
						<span className="text-muted">{t("player.honours.unknown")}</span>
					)}
					<Part label={t("player.honours.during")} past={data.career} />
				</>
			)}
		</section>
	);
}

/** «6 Worlds, 2 MSI and 10 leagues», the most important first. */
function useTitles() {
	const { t, i18n } = useTranslation();
	return (titles: PastHonours["titles"]) => {
		const counts = HONOUR_EVENTS.flatMap((event) => {
			const count = titles.filter((title) => title.event === event).length;
			return count ? [t(`player.honours.event.${event}`, { count })] : [];
		});
		return counts.length
			? new Intl.ListFormat(i18n.language).format(counts)
			: t("player.honours.none");
	};
}

/**
 * How many of the titles are of one part. Which ones, its lost finals and
 * awards go in the tooltip: the line of a long career must fit in the card.
 */
function Part({
	label,
	past: { titles, lostFinals, awards },
	source,
}: {
	label: string;
	past: PastHonours;
	source?: string;
}) {
	const { t } = useTranslation();
	const titlesOf = useTitles();
	const labelId = useId();
	const detail = t("player.honours.detail", {
		titles: titlesOf(titles),
		finals: lostFinals.length,
		awards: awards.length,
	});
	return (
		<Tooltip
			focusable
			heading={label}
			content={source ? `${detail} ${source}` : detail}
		>
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields. */}
			<span role="group" aria-labelledby={labelId}>
				<span id={labelId} className="me-2 text-muted">
					{label}
				</span>
				<span className="font-semibold tabular-nums">{titles.length}</span>
			</span>
		</Tooltip>
	);
}
