import type { PitTimers } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { MapIcon } from "../assets/map-icon";
import type { DrakesAhead } from "./pit-timers";
import { clockTime } from "./playback";

type Pit = keyof PitTimers;

/**
 * When a pit's next objective spawns at `second` of the game (#886): "up" or a
 * countdown, with the clock time and the pit's rules in its tooltip. Small, so
 * the minimap (#876) can set one by each pit; there the pit shows the
 * objective's icon itself, so the timer goes without it (`icon={false}`).
 * The dragon says its type and, once the map is set, whose soul it gives (#913).
 */
export function PitTimer({
	pit,
	timer,
	second,
	drakes = {},
	icon = true,
}: {
	pit: Pit;
	timer: PitTimers[Pit];
	second: number;
	/** The dragon types known by then; none in older games. */
	drakes?: DrakesAhead | undefined;
	icon?: boolean;
}) {
	const { t } = useTranslation();
	const { objective, at, until } = timer;
	const up = at <= second;
	const name = t(`draft.match.pit.${pit}`);
	const { next, map } = objective === "dragon" ? drakes : {};
	const tooltip = [
		up ? null : t("draft.match.pit.spawns", { time: clockTime(at) }),
		until !== null && (objective === "grub" || objective === "herald")
			? t(`draft.match.pit.leaves.${objective}`, { time: clockTime(until) })
			: null,
		map
			? t("draft.match.pit.mapSoul", {
					soul: t(`draft.match.drake.soul.${map}`),
				})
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
				{icon && <MapIcon kind={objective} drake={next} size="size-5" />}
				<b className="truncate">
					{next
						? t(`draft.match.drake.title.${next}`)
						: t(`draft.match.pit.name.${objective}`)}
				</b>
				<span className="tabular-nums">
					{up
						? t(`draft.match.pit.up.${objective}`)
						: t("draft.match.pit.in", { time: clockTime(at - second) })}
				</span>
			</section>
		</Tooltip>
	);
}
