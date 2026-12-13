import type { Item, Role } from "@rift-legends/contracts";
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
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRealItem } from "../assets/real-item";
import { realItemBuilds, realItemsFor } from "./real-items";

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

const slotBox =
	"flex size-(--item-slot,1rem) shrink-0 items-center justify-center rounded-control border border-line";

/** A slot with the simulation's generic icon for its category (#338). */
function GenericItem({ item }: { item: Item }) {
	const { t } = useTranslation();
	const Icon = itemIcons[item];
	const label = t(`draft.match.progress.item.${item}`);
	return (
		<Tooltip content={label}>
			<span
				role="img"
				aria-label={label}
				className={`${slotBox} bg-surface text-action`}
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
}

/**
 * A slot drawn as a real item (plan 46): its cached icon, with its real name
 * and the category the match counts. Without the icon or the name in the
 * cache, or if the picture fails, the generic icon.
 */
function RealItem({ item, id }: { item: Item; id: number }) {
	const { t } = useTranslation();
	const real = useRealItem(id);
	const [failed, setFailed] = useState<string>();
	if (!real || real.src === failed) return <GenericItem item={item} />;
	const category = t(`draft.match.progress.item.${item}`);
	return (
		<Tooltip heading={real.name} content={category}>
			<span
				role="img"
				aria-label={t("draft.match.progress.realItem", {
					name: real.name,
					category,
				})}
				className={`${slotBox} overflow-hidden bg-canvas`}
			>
				<img
					src={real.src}
					alt=""
					aria-hidden="true"
					onError={() => setFailed(real.src)}
					className="size-full object-cover"
				/>
			</span>
		</Tooltip>
	);
}

/**
 * A player's six slots, 16 px each; a tight track narrows them with
 * `--item-slot` and `--item-gap`. Each bought slot is drawn as the real item
 * pros buy with the champion in the role, or generic when there is none.
 */
export function ChampionItems({
	items,
	champion,
	role,
}: {
	items: readonly Item[];
	champion: string;
	role: Role;
}) {
	const { t } = useTranslation();
	const real = useMemo(
		() => realItemsFor(items, champion, role, realItemBuilds),
		[items, champion, role],
	);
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
				const id = real[index];
				if (!item)
					return (
						<span
							key={index}
							aria-hidden="true"
							className={`${slotBox} bg-canvas`}
						/>
					);
				return id ? (
					<RealItem key={index} item={item} id={id} />
				) : (
					<GenericItem key={index} item={item} />
				);
			})}
		</span>
	);
}
