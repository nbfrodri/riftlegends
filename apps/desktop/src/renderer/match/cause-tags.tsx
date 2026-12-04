import type { MatchEvent, Spell } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SpellIcon } from "../assets/spell-icon";

type Cause = MatchEvent["causes"][number];

/** Causes that name a summoner spell (#374): the tag carries its icon (#875). */
const spells: Partial<Record<string, Spell>> = {
	flash: "flash",
	teleport: "teleport",
	ignite: "ignite",
	exhaust: "exhaust",
	heal: "heal",
	barrier: "barrier",
	cleanse: "cleanse",
	stealSmite: "smite",
	stealOpposingSmite: "smite",
};

/** Tags shown; the rest are only in the sentence, as the old summary did. */
const SHOWN = 3;

const GROUPS = {
	favored: { Icon: TrendingUp, color: "text-good" },
	against: { Icon: TrendingDown, color: "text-bad" },
} as const;

/**
 * Why an event went its way, at a glance (#1014): short tags in the colour of
 * their sign («Vivos», «Peleas» in green, «Estructuras» in red). The whole
 * sentence («Helped by the players alive and teamfighting. Held back by …»)
 * is the accessible name and the tooltip. `causes` come weightiest first: only
 * the first three get a tag, and «and 4 more» says the sentence has the rest.
 */
export function CauseTags({ causes }: { causes: readonly Cause[] }) {
	const { t, i18n } = useTranslation();
	const list = new Intl.ListFormat(i18n.language);
	const bySign = (items: readonly Cause[]) =>
		(["favored", "against"] as const)
			.map((sign) => ({
				sign,
				items: items.filter(({ points }) =>
					sign === "favored" ? points >= 0 : points < 0,
				),
			}))
			.filter(({ items }) => items.length > 0);
	const groups = bySign(causes);
	if (groups.length === 0) return null;
	const hidden = causes.length - SHOWN;
	const sentence = groups
		.map(({ sign, items }) =>
			t(`draft.match.${sign}`, {
				factor: list.format(
					items.map(({ key }) =>
						t(`draft.match.cause.${key}`, { defaultValue: key }),
					),
				),
			}),
		)
		.join(" ");
	return (
		<Tooltip content={sentence}>
			<p
				role="img"
				aria-label={sentence}
				className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-semibold text-[13px]"
			>
				{bySign(causes.slice(0, SHOWN)).map(({ sign, items }) => {
					const { Icon, color } = GROUPS[sign];
					return (
						<span
							key={sign}
							data-sign={sign}
							className={`inline-flex flex-wrap items-center gap-x-2 ${color}`}
						>
							<Icon aria-hidden className="size-4 shrink-0" />
							{items.map(({ key }) => {
								const spell = spells[key];
								return (
									<span
										key={key}
										className="inline-flex items-center gap-1 whitespace-nowrap"
									>
										{spell && <SpellIcon spell={spell} small />}
										<span data-cause-tag>
											{t(`draft.match.causeTag.${key}`, { defaultValue: key })}
										</span>
									</span>
								);
							})}
						</span>
					);
				})}
				{hidden > 0 && (
					<span className="font-normal text-muted">
						{t("draft.match.moreCauses", { count: hidden })}
					</span>
				)}
			</p>
		</Tooltip>
	);
}
