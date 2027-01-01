import type { DraftAdvice } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useId } from "react";
import { useTranslation } from "react-i18next";

type Component = DraftAdvice["options"][number]["components"][number];

export const FACTOR_LABEL =
	"font-semibold text-[11px] text-muted uppercase tracking-[0.055em]";

/** Weight of a factor relative to the strongest one of its decision. */
const weightOf = (points: number, strongest: number) => {
	const share = Math.abs(points) / strongest;
	return share >= 0.6 ? "high" : share >= 0.3 ? "medium" : "low";
};

/** A factor in words. */
function useFactorName() {
	const { t } = useTranslation();
	return ({ key }: Component) =>
		t(`draft.aiPanel.factor.${key}` as "draft.aiPanel.factor.meta", {
			defaultValue: key,
		});
}

/** How many factors are left out, and which ones in the tooltip. */
function MoreFactors(props: { title: string; factors: readonly Component[] }) {
	const { i18n } = useTranslation();
	const nameOf = useFactorName();
	if (props.factors.length === 0) return null;
	const names = new Intl.ListFormat(i18n.language).format(
		props.factors.map(nameOf),
	);
	return (
		<Tooltip heading={props.title} content={names} focusable>
			{/* Over the card's button, which covers it whole. */}
			<span className="relative z-1 rounded-control border border-line px-1.5 font-semibold text-[11px] text-muted leading-4 hover:border-action focus-visible:outline-2 focus-visible:outline-action">
				+{props.factors.length}
			</span>
		</Tooltip>
	);
}

/** Factors as words with a short bar each; the weight is read out as a word. */
function FactorList({
	id,
	title,
	note,
	factors,
	limit = factors.length,
	strongest,
	tone,
}: {
	id: string;
	title: string;
	/** A line of its own, without a weight, before the factors. */
	note?: string | undefined;
	factors: readonly Component[];
	limit?: number | undefined;
	strongest: number;
	tone: "bg-good" | "bg-bad";
}) {
	const { t } = useTranslation();
	const nameOf = useFactorName();
	if (factors.length === 0 && !note) return null;
	return (
		<>
			<div className="mt-2 mb-1 flex items-center justify-between gap-2">
				<h4 id={id} className={FACTOR_LABEL}>
					{title}
				</h4>
				<MoreFactors title={title} factors={factors.slice(limit)} />
			</div>
			<ul aria-labelledby={id} className="grid gap-1">
				{note && <li className="leading-tight">{note}</li>}
				{factors.slice(0, limit).map((factor) => (
					<li
						key={factor.key}
						className="grid grid-cols-[minmax(0,1fr)_64px] items-center gap-3 @max-[260px]:grid-cols-1 @max-[260px]:gap-1"
					>
						<span className="leading-tight">{nameOf(factor)}</span>
						<span
							aria-hidden="true"
							className="h-1.5 overflow-hidden rounded-full bg-surface"
						>
							<span
								className={`block h-full rounded-full ${tone}`}
								style={{
									width: `${Math.max(10, Math.round((Math.abs(factor.points) * 100) / strongest))}%`,
								}}
							/>
						</span>
						<span className="sr-only">
							{t(`draft.aiPanel.weight.${weightOf(factor.points, strongest)}`)}
						</span>
					</li>
				))}
			</ul>
		</>
	);
}

/** The strongest factor of `components`, which the bars are measured against. */
export const strongestOf = (components: readonly Component[]) =>
	Math.max(1, ...components.map(({ points }) => Math.abs(points)));

/**
 * Why a champion, by weight: what speaks for it and what against it. A pick
 * without points for its player is outside their pool (#2256): that weighs
 * nothing, so it is said without a bar.
 */
export function Factors({
	action,
	components,
	limit,
	strongest = strongestOf(components),
}: {
	action: "ban" | "pick";
	components: readonly Component[];
	/** Reasons shown; the rest go in a tooltip. What is against it always shows. */
	limit?: number;
	strongest?: number;
}) {
	const { t } = useTranslation();
	const id = useId();
	const factors = [...components].sort(
		(a, b) => Math.abs(b.points) - Math.abs(a.points),
	);
	const unplayed =
		action === "pick" && !factors.some(({ key }) => key === "comfort");
	if (factors.length === 0 && !unplayed)
		return <p className="mt-1 text-muted">{t("draft.aiPanel.noFactors")}</p>;
	return (
		<>
			<FactorList
				id={`${id}-reasons`}
				title={t("draft.aiPanel.reasons")}
				factors={factors.filter((f) => f.points > 0)}
				limit={limit}
				strongest={strongest}
				tone="bg-good"
			/>
			<FactorList
				id={`${id}-against`}
				title={t("draft.aiPanel.against")}
				note={unplayed ? t("draft.aiPanel.notPlayed") : undefined}
				factors={factors.filter((f) => f.points < 0)}
				strongest={strongest}
				tone="bg-bad"
			/>
		</>
	);
}
