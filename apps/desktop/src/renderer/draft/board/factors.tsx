import type { DraftAdvice } from "@rift-legends/contracts";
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

/** Factors as words with a short bar each; the weight is read out as a word. */
function FactorList({
	id,
	title,
	factors,
	strongest,
	tone,
}: {
	id: string;
	title: string;
	factors: readonly Component[];
	strongest: number;
	tone: "bg-good" | "bg-bad";
}) {
	const { t } = useTranslation();
	if (factors.length === 0) return null;
	return (
		<>
			<h4 id={id} className={`mt-2 mb-1 ${FACTOR_LABEL}`}>
				{title}
			</h4>
			<ul aria-labelledby={id} className="grid gap-1">
				{factors.map(({ key, points }) => (
					<li
						key={key}
						className="grid grid-cols-[minmax(0,1fr)_64px] items-center gap-3 @max-[260px]:grid-cols-1 @max-[260px]:gap-1"
					>
						<span className="truncate">
							{t(`draft.aiPanel.factor.${key}` as "draft.aiPanel.factor.meta", {
								defaultValue: key,
							})}
						</span>
						<span
							aria-hidden="true"
							className="h-1.5 overflow-hidden rounded-full bg-surface"
						>
							<span
								className={`block h-full rounded-full ${tone}`}
								style={{
									width: `${Math.max(10, Math.round((Math.abs(points) * 100) / strongest))}%`,
								}}
							/>
						</span>
						<span className="sr-only">
							{t(`draft.aiPanel.weight.${weightOf(points, strongest)}`)}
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

/** Why a champion, by weight: what speaks for it and what against it. */
export function Factors({
	components,
	strongest = strongestOf(components),
}: {
	components: readonly Component[];
	strongest?: number;
}) {
	const { t } = useTranslation();
	const id = useId();
	const factors = [...components].sort(
		(a, b) => Math.abs(b.points) - Math.abs(a.points),
	);
	if (factors.length === 0)
		return <p className="mt-1 text-muted">{t("draft.aiPanel.noFactors")}</p>;
	return (
		<>
			<FactorList
				id={`${id}-reasons`}
				title={t("draft.aiPanel.reasons")}
				factors={factors.filter((f) => f.points > 0)}
				strongest={strongest}
				tone="bg-good"
			/>
			<FactorList
				id={`${id}-against`}
				title={t("draft.aiPanel.against")}
				factors={factors.filter((f) => f.points < 0)}
				strongest={strongest}
				tone="bg-bad"
			/>
		</>
	);
}
