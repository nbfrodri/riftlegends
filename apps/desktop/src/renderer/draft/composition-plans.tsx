import type { CompositionPlan, MatchPlan } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { TrendingDown, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** The plays shown of each team: the ones its plan moves the most. */
const SHOWN = 4;

type PlanPlay = CompositionPlan["plays"][number];

function PlayChip({ play, when, percent }: PlanPlay) {
	const { t } = useTranslation();
	const more = percent > 0;
	const Icon = more ? TrendingUp : TrendingDown;
	const direction = more ? "more" : "less";
	const size = Math.abs(percent);
	const hint = t(`draft.plan.composition.${direction}.hint`, {
		percent: size,
		when: t(`draft.plan.composition.when.${when}`),
	});
	return (
		<li>
			<Tooltip content={hint} side="top">
				<span
					// biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip opens on keyboard focus.
					tabIndex={0}
					className="inline-flex items-center gap-1.5 bg-panel px-2 py-1 text-[clamp(13px,0.95vw,18px)] leading-tight"
				>
					<Icon aria-hidden="true" className="size-[1.1em] text-action" />
					{t(`draft.plan.composition.${direction}`, {
						play: t(`draft.plan.composition.play.${play}` as never),
						percent: size,
					})}
					<span className="sr-only">{hint}</span>
				</span>
			</Tooltip>
		</li>
	);
}

function TeamPlan({
	side,
	plan,
}: {
	side: "own" | "rival";
	plan: CompositionPlan;
}) {
	const { t } = useTranslation();
	const [primary, secondary] = plan.identities.map((id) =>
		t(`draft.plan.composition.identity.${id}` as never),
	);
	const label = t(`draft.plan.composition.${side}`);
	// The rival's side mirrors the user's.
	const end = side === "rival" ? "justify-end" : "";
	const name = !primary
		? t("draft.plan.composition.none")
		: secondary
			? t("draft.plan.composition.two", { primary, secondary })
			: primary;
	return (
		<fieldset aria-label={label} className="m-0 min-w-0 border-0 p-0">
			<p
				className={`flex flex-wrap items-baseline gap-x-2 text-[clamp(14px,0.95vw,20px)] ${end}`}
			>
				<span className="text-muted">{label}</span>
				<strong>{name}</strong>
			</p>
			{plan.plays.length > 0 && (
				<ul className={`mt-1.5 flex flex-wrap gap-1.5 ${end}`}>
					{plan.plays.slice(0, SHOWN).map((entry) => (
						<PlayChip key={`${entry.play}-${entry.when}`} {...entry} />
					))}
				</ul>
			)}
		</fieldset>
	);
}

/**
 * What both compositions go for and avoid in the game, from their identities
 * (plan 08, #355): it decides which plays come and who starts them. Between
 * them, `children` compares both teams.
 */
export function CompositionPlans({
	compositions,
	children,
}: Pick<MatchPlan, "compositions"> & { children: ReactNode }) {
	return (
		<div className="grid grid-cols-[1fr_1.2fr_1fr] gap-6 border-line border-t pt-[14px]">
			<TeamPlan side="own" plan={compositions.own} />
			{children}
			<TeamPlan side="rival" plan={compositions.rival} />
		</div>
	);
}
