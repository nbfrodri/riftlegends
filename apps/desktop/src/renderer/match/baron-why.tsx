import type { MatchEvent } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";

/** What came before a side went for a baron, and the reasons it can have after each (#1982, #2069, #2073). */
const REASONS = {
	pick: ["afterPick", "pickGold", "junglerDown"],
	fight: ["fightGold"],
} as const;

/**
 * Why a side went for the baron it took, in one short line («Fueron tras una
 * cazada: más vivos y más oro»). The tooltip explains each reason; a screen
 * reader hears them as its description.
 */
export function BaronWhy({ causes }: Pick<MatchEvent, "causes">) {
	const { t, i18n } = useTranslation();
	const list = new Intl.ListFormat(i18n.language);
	return (["pick", "fight"] as const).map((after) => {
		const reasons = REASONS[after].filter((mark) =>
			causes.some(({ key }) => key === mark),
		);
		if (reasons.length === 0) return null;
		const line = t(`draft.match.baronWhy.${after}`, {
			reasons: list.format(
				reasons.map((mark) => t(`draft.match.baronReason.${mark}`)),
			),
		});
		const explained = reasons.map((mark) => t(`draft.match.cause.${mark}`));
		return (
			<Tooltip
				key={after}
				extra={
					<ul className="list-disc space-y-1 pl-4 text-left">
						{explained.map((text) => (
							<li key={text} className="marker:text-muted">
								{text}
							</li>
						))}
					</ul>
				}
			>
				<p
					role="img"
					aria-label={line}
					aria-description={explained.join(" ")}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip opens on keyboard focus.
					tabIndex={0}
					className="w-fit text-muted focus-visible:outline-offset-1"
				>
					{line}
				</p>
			</Tooltip>
		);
	});
}
