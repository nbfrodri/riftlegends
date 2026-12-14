import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { PlayIcon } from "./play-icon";
import type { PlayMark } from "./play-marks";
import { clockTime } from "./playback";
import { mapPoint } from "./rift-layout";
import { At } from "./rift-structures";
import type { TeamNames } from "./scoreboard";

/**
 * Beside its spot, towards the centre of the map: the tower or camp under it
 * stays in sight and the mark never leaves the map.
 */
function towardsCentre(mark: PlayMark) {
	const { left, top } = mapPoint(mark.world);
	return `${left < 50 ? "left-[55%]" : "right-[55%]"} ${top < 50 ? "top-[55%]" : "bottom-[55%]"}`;
}

function Play({ mark, names }: { mark: PlayMark; names: TeamNames }) {
	const { t } = useTranslation();
	const play = t(`draft.match.kind.${mark.kind}`);
	const said = t("draft.match.playMark", {
		play,
		team: names[mark.side],
		time: clockTime(mark.at),
	});
	const label =
		mark.plates > 0
			? t("draft.match.playMarkPlates", {
					mark: said,
					plates: t("draft.match.plates", { count: mark.plates }),
				})
			: said;
	return (
		<At world={mark.world}>
			<span className="relative flex size-[1.4em]">
				<span className={`absolute ${towardsCentre(mark)}`}>
					<Tooltip heading={play} content={label}>
						<span
							role="img"
							aria-label={label}
							data-side={mark.side}
							className="flex items-center gap-0.5 whitespace-nowrap rounded-full border border-(--side) bg-bg/85 p-[0.2em] font-bold text-(--side) text-[0.85em] leading-none [filter:drop-shadow(0_0_2px_rgb(0_0_0/0.9))]"
						>
							<PlayIcon kind={mark.kind} className="size-[1.25em]" />
							{mark.plates > 0 && (
								<span aria-hidden="true" className="pr-[0.2em] tabular-nums">
									{mark.plates}
								</span>
							)}
						</span>
					</Tooltip>
				</span>
			</span>
		</At>
	);
}

/** The latest plays on the map, each at its spot (plan 45, V22, #1401). */
export function RiftPlays({
	plays,
	names,
}: {
	plays: readonly PlayMark[];
	names: TeamNames;
}) {
	const { t } = useTranslation();
	if (plays.length === 0) return null;
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not map marks.
		<div
			role="group"
			aria-label={t("draft.match.recentPlays")}
			className="contents"
		>
			{plays.map((mark) => (
				<Play
					key={`${mark.at}-${mark.world.join()}`}
					mark={mark}
					names={names}
				/>
			))}
		</div>
	);
}
