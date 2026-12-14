import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useReducedMotion } from "@rift-legends/ui-kit/lib/use-reduced-motion";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAssetSrc } from "../assets";
import { useDraftContent } from "../draft/session";
import { PlayIcon } from "./play-icon";
import { type PlayMark, playOpacity } from "./play-marks";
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
	return `${left < 50 ? "left-[90%]" : "right-[90%]"} ${top < 50 ? "top-[90%]" : "bottom-[90%]"}`;
}

/** Whom a mark can show: a player's champion, by id and name. */
export type PlayFaces = ReadonlyMap<
	string,
	{ champion: string; championName: string }
>;

/**
 * The champion of the one who died, greyed as in the log, with real content
 * and its portrait cached; the play's icon otherwise.
 */
function PlayFace({ mark, faces }: { mark: PlayMark; faces: PlayFaces }) {
	const real = useDraftContent() === "real";
	const champion = (mark.victim && faces.get(mark.victim)?.champion) || "";
	const src = useAssetSrc("cdragon", `champions/${champion}.png`);
	const [failed, setFailed] = useState<string>();
	if (!real || !champion || !src || src === failed)
		return <PlayIcon kind={mark.kind} className="size-[1.35em]" />;
	return (
		<img
			data-play-portrait={champion}
			src={src}
			alt=""
			aria-hidden="true"
			onError={() => setFailed(src)}
			className="size-full rounded-full object-cover grayscale"
		/>
	);
}

function Play({
	mark,
	names,
	faces,
	second,
}: {
	mark: PlayMark;
	names: TeamNames;
	faces: PlayFaces;
	second: number;
}) {
	const { t } = useTranslation();
	const reduced = useReducedMotion();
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
			<span
				data-play
				data-side={mark.side}
				// Fades out over its last seconds; with reduced motion it just goes.
				style={reduced ? undefined : { opacity: playOpacity(mark.at, second) }}
				className="relative flex size-[1.4em] items-center justify-center transition-opacity duration-250 ease-linear [filter:drop-shadow(0_0_1px_rgb(0_0_0/0.95))_drop-shadow(0_0_3px_rgb(0_0_0/0.8))]"
			>
				{/* The exact spot of the play. */}
				<span className="size-[0.45em] rounded-full bg-(--side)" />
				<span className={`absolute ${towardsCentre(mark)}`}>
					<Tooltip heading={play} content={label}>
						<span
							role="img"
							aria-label={label}
							className="relative flex size-[2.2em] items-center justify-center rounded-full bg-(--side) p-[0.15em] text-canvas"
						>
							<PlayFace mark={mark} faces={faces} />
							{mark.plates > 0 && (
								<span
									data-plates
									aria-hidden="true"
									className="absolute -right-[0.55em] -bottom-[0.45em] flex min-w-[1.45em] justify-center rounded-full border-2 border-canvas bg-text px-[0.2em] font-bold text-[0.95em] text-canvas tabular-nums leading-[1.25]"
								>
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
	faces,
	second,
}: {
	plays: readonly PlayMark[];
	names: TeamNames;
	faces: PlayFaces;
	second: number;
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
					faces={faces}
					second={second}
				/>
			))}
		</div>
	);
}
