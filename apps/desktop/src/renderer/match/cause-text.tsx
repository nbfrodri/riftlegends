import type { MatchEvent, Spell } from "@rift-legends/contracts";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { SpellIcon } from "../assets/spell-icon";

type Cause = MatchEvent["causes"][number];

/** Causes that name a summoner spell (#374): the log shows its icon by the name (#875). */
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

/** Where the list of causes goes inside «Helped by {{factor}}.». */
const SLOT = "\u0000";

/**
 * Why an event went its way: «Helped by the Flash ready and vision. Held back
 * by …». A cause that names a summoner spell carries its small icon, kept on
 * the same line as its words; the icon is decorative, the words name it.
 */
export function CauseText({ causes }: { causes: readonly Cause[] }) {
	const { t, i18n } = useTranslation();
	const list = new Intl.ListFormat(i18n.language);
	const groups = {
		favored: causes.filter(({ points }) => points >= 0),
		against: causes.filter(({ points }) => points < 0),
	};
	return (["favored", "against"] as const)
		.filter((group) => groups[group].length > 0)
		.map((group, index) => {
			const items = groups[group];
			const [before, after] = t(`draft.match.${group}`, {
				factor: SLOT,
			}).split(SLOT);
			let item = 0;
			const parts = list
				.formatToParts(
					items.map(({ key }) =>
						t(`draft.match.cause.${key}`, { defaultValue: key }),
					),
				)
				.map((part, i) => {
					const spell =
						part.type === "element"
							? spells[items[item++]?.key ?? ""]
							: undefined;
					return (
						// biome-ignore lint/suspicious/noArrayIndexKey: the parts keep the list's order.
						<Fragment key={i}>
							{spell ? (
								<span
									data-cause-spell={spell}
									className="inline-flex items-center gap-1 whitespace-nowrap align-bottom"
								>
									<SpellIcon spell={spell} small />
									{part.value}
								</span>
							) : (
								part.value
							)}
						</Fragment>
					);
				});
			return (
				<Fragment key={group}>
					{index > 0 && " "}
					{before}
					{parts}
					{after}
				</Fragment>
			);
		});
}
