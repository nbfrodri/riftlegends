import type { PitTimers } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { MapIcon } from "../assets/map-icon";
import { clockTime } from "./playback";

type Pit = keyof PitTimers;

/**
 * When a pit's next objective spawns at `second` of the game (#886): "up" or a
 * countdown, with the clock time and the pit's rules in its tooltip. Small, so
 * the minimap (#876) can set one by each pit; there the pit shows the
 * objective's icon itself, so the timer goes without it (`icon={false}`).
 */
export function PitTimer({
	pit,
	timer,
	second,
	icon = true,
}: {
	pit: Pit;
	timer: PitTimers[Pit];
	second: number;
	icon?: boolean;
}) {
	const { t } = useTranslation();
	const { objective, at, until } = timer;
	const up = at <= second;
	const name = t(`draft.match.pit.${pit}`);
	const tooltip = [
		up ? null : t("draft.match.pit.spawns", { time: clockTime(at) }),
		until !== null && (objective === "grub" || objective === "herald")
			? t(`draft.match.pit.leaves.${objective}`, { time: clockTime(until) })
			: null,
		t(`draft.match.pit.rule.${pit}`),
	]
		.filter(Boolean)
		.join(" ");
	return (
		<Tooltip heading={name} content={tooltip}>
			<section
				aria-label={name}
				className="flex min-w-0 items-center gap-2 whitespace-nowrap"
			>
				{icon && <MapIcon kind={objective} size="size-5" />}
				<b className="truncate">{t(`draft.match.pit.name.${objective}`)}</b>
				<span className="tabular-nums">
					{up
						? t(`draft.match.pit.up.${objective}`)
						: t("draft.match.pit.in", { time: clockTime(at - second) })}
				</span>
			</section>
		</Tooltip>
	);
}
