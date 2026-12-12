import type { Item } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import {
	Crosshair,
	Footprints,
	HeartHandshake,
	HeartOff,
	type LucideIcon,
	Shield,
	ShieldHalf,
	ShieldPlus,
	Sword,
	WandSparkles,
} from "lucide-react";
import { useTranslation } from "react-i18next";

const itemIcons = {
	boots: Footprints,
	crit: Crosshair,
	fighter: Sword,
	mage: WandSparkles,
	tank: Shield,
	utility: HeartHandshake,
	armor: ShieldHalf,
	magicResist: ShieldPlus,
	antiHeal: HeartOff,
} satisfies Record<Item, LucideIcon>;

const slots = [0, 1, 2, 3, 4, 5];

export function ChampionLevel({ level }: { level: number }) {
	const { t } = useTranslation();
	const label = t("draft.match.progress.level", { level });
	return (
		<Tooltip content={label}>
			<span className="inline-flex whitespace-nowrap rounded-control border border-line bg-canvas px-1 py-px font-semibold text-[10px] text-text leading-none tabular-nums">
				<span aria-hidden="true">
					{t("draft.match.progress.levelShort", { level })}
				</span>
				<span className="sr-only">{label}</span>
			</span>
		</Tooltip>
	);
}

/** 16 px slots; a tight track narrows them with `--item-slot` and `--item-gap`. */
export function ChampionItems({ items }: { items: readonly Item[] }) {
	const { t } = useTranslation();
	const slot =
		"flex size-(--item-slot,1rem) shrink-0 items-center justify-center rounded-control border";
	return (
		// biome-ignore lint/a11y/useSemanticElements: these slots are read-only, with no form controls.
		<span
			role="group"
			aria-label={t(
				items.length
					? "draft.match.progress.items"
					: "draft.match.progress.noItems",
			)}
			className="inline-flex gap-(--item-gap,0.125rem) align-middle"
		>
			{slots.map((index) => {
				const item = items[index];
				if (!item)
					return (
						<span
							key={index}
							aria-hidden="true"
							className={`${slot} border-line bg-canvas`}
						/>
					);
				const Icon = itemIcons[item];
				const label = t(`draft.match.progress.item.${item}`);
				return (
					<Tooltip key={index} content={label}>
						<span
							role="img"
							aria-label={label}
							className={`${slot} border-line bg-surface text-action`}
						>
							<Icon
								aria-hidden="true"
								size={12}
								strokeWidth={2}
								className="size-[calc(var(--item-slot,1rem)*0.75)]"
							/>
						</span>
					</Tooltip>
				);
			})}
		</span>
	);
}
