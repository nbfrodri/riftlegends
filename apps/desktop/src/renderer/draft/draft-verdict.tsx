import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { effectOf, useChanceText, useReading } from "./win-probability";

const VERDICTS = {
	up: { Icon: TrendingUp, text: "draft.result.why.draftUp" },
	down: { Icon: TrendingDown, text: "draft.result.why.draftDown" },
} as const;

/**
 * What the user's draft gave in a played game (#2258): its chances before and
 * after the draft, never the result. Says nothing if it barely moved them or
 * the core no longer knows them.
 */
export function DraftVerdict(props: { sessionId: number; game: number }) {
	const { t } = useTranslation();
	const chance = useChanceText();
	const { view } = useReading({
		sessionId: props.sessionId,
		params: { screen: "result", game: props.game },
	});
	if (!view || !("before" in view) || !view.after) return null;
	const { moved, tone } = effectOf(view.before, view.after);
	if (moved === "same") return null;
	const { Icon, text } = VERDICTS[moved];
	return (
		<Tooltip
			focusable
			content={t("draft.result.why.draftHint", {
				before: chance(view.before),
				after: chance(view.after),
			})}
		>
			<p
				className={`flex w-fit max-w-full items-center gap-1.5 font-semibold ${tone}`}
			>
				<Icon aria-hidden="true" className="size-4 shrink-0" />
				<span>{t(text)}</span>
			</p>
		</Tooltip>
	);
}
