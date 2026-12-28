import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useReducedMotion } from "@rift-legends/ui-kit/lib/use-reduced-motion";
import { type FocusEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAssetSrc } from "../assets";
import { useDraftContent } from "../draft/session";
import { useHeldPlays } from "./held-plays";
import { PlayIcon } from "./play-icon";
import { type PlayMark, playOpacity, showsVictim } from "./play-marks";
import { clockTime } from "./playback";
import { At } from "./rift-structures";
import type { TeamNames } from "./scoreboard";

/** Whom a mark can show and name: each player's handle and champion. */
export type PlayFaces = ReadonlyMap<
	string,
	{ handle: string; champion: string; championName: string }
>;

/**
 * The champion of the one who died, greyed as in the log, with real content
 * and its portrait cached; the play's icon otherwise.
 */
function PlayFace({ mark, faces }: { mark: PlayMark; faces: PlayFaces }) {
	const real = useDraftContent() === "real";
	const victim = showsVictim(mark.kind) ? mark.victim : undefined;
	const champion = (victim && faces.get(victim)?.champion) || "";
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

/** What the picture of a mark does not say (#2142): who died, what was taken. */
function playDetail(mark: PlayMark, faces: PlayFaces, t: Translate): string {
	const nameOf = (id: string) => faces.get(id)?.handle ?? id;
	const { deaths, plates } = mark;
	const kill =
		deaths &&
		t("draft.match.playMarkKill", {
			killer: nameOf(deaths.told.killer),
			victim: nameOf(deaths.told.victim),
		});
	return [
		kill && deaths.more > 0
			? t("draft.match.playMarkKills", { kill, count: deaths.more })
			: kill,
		plates > 0 && t("draft.match.plates", { count: plates }),
	]
		.filter(Boolean)
		.join(". ");
}

function Play({
	mark,
	names,
	faces,
	opacity,
	...holding
}: {
	mark: PlayMark;
	names: TeamNames;
	faces: PlayFaces;
	opacity: number;
	onPointerEnter: () => void;
	onPointerLeave: () => void;
	onFocus: (event: FocusEvent<HTMLElement>) => void;
	onBlur: () => void;
}) {
	const { t } = useTranslation();
	const reduced = useReducedMotion();
	const defence = mark.kind === "nexusDefence";
	// «Fell defending the nexus» is the rival's: its detail says who did it.
	const heading = t(`draft.match.${defence ? "playMarkDefence" : "playMark"}`, {
		play: t(`draft.match.kind.${mark.kind}`, {
			count: (mark.deaths?.more ?? 0) + 1,
		}),
		team: names[mark.side],
		time: clockTime(mark.at),
	});
	const detail = playDetail(mark, faces, t);
	return (
		<At world={mark.world}>
			<span
				data-play
				data-side={mark.side}
				// Fades out over its last seconds; with reduced motion it just goes.
				style={reduced ? undefined : { opacity }}
				className="relative flex size-[1.4em] items-center justify-center transition-opacity duration-250 ease-linear [filter:drop-shadow(0_0_1px_rgb(0_0_0/0.95))_drop-shadow(0_0_3px_rgb(0_0_0/0.8))]"
			>
				{/* The exact spot of the play. */}
				<span className="size-[0.45em] rounded-full bg-(--side)" />
				<span
					className="absolute -translate-x-1/2 -translate-y-1/2"
					style={{
						left: `calc(50% + ${mark.offset[0]}em)`,
						top: `calc(50% + ${mark.offset[1]}em)`,
					}}
				>
					<Tooltip heading={heading} content={detail}>
						<span
							role="img"
							aria-label={[heading, detail].filter(Boolean).join(". ")}
							// biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip opens on keyboard focus.
							tabIndex={0}
							{...holding}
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
	const { marks, isHeld, hold, release } = useHeldPlays(plays);
	if (marks.length === 0) return null;
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not map marks.
		<div
			role="group"
			aria-label={t("draft.match.recentPlays")}
			className="contents"
		>
			{marks.map((mark) => (
				<Play
					key={`${mark.at}-${mark.world.join()}`}
					mark={mark}
					names={names}
					faces={faces}
					opacity={isHeld(mark) ? 1 : playOpacity(mark.until, second)}
					onPointerEnter={() => hold("pointer", mark)}
					onPointerLeave={() => release("pointer")}
					// A click focuses it too, but the pointer already holds it.
					onFocus={({ currentTarget }) => {
						if (currentTarget.matches(":focus-visible")) hold("focus", mark);
					}}
					onBlur={() => release("focus")}
				/>
			))}
		</div>
	);
}
