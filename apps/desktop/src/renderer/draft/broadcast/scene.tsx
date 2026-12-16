import { useReducedMotion } from "@rift-legends/ui-kit/lib/use-reduced-motion";
import { animate } from "motion/mini";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ChampionPortrait } from "../champion-portrait";
import { championLabel, teamName, useDraftSession } from "../session";
import { TeamCrest } from "../team-crest";
import { pacing } from "./pacing";

function Sweep({ position }: { position: number | undefined }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const track = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const element = canvas.current;
		if (!element || typeof WebGL2RenderingContext === "undefined") return;
		let disposed = false;
		let destroy: (() => void) | undefined;
		void import("./sweep")
			.then(async ({ drawSweep }) => {
				if (disposed) return;
				destroy = await drawSweep(element);
				if (disposed) destroy?.();
			})
			.catch((error) => console.warn("Draft sweep unavailable", error));
		return () => {
			disposed = true;
			destroy?.();
		};
	}, []);
	useLayoutEffect(() => {
		if (position === undefined || !track.current?.animate) return;
		const sweep = animate(
			[track.current],
			{ transform: ["translateX(-35%)", "translateX(100%)"] },
			{
				duration: pacing.sweepMs / 1000,
				ease: pacing.ease,
			},
		);
		return () => sweep.complete();
	}, [position]);
	return (
		<div
			ref={track}
			aria-hidden="true"
			className="pointer-events-none absolute inset-0"
			style={{ transform: "translateX(100%)" }}
		>
			<canvas ref={canvas} className="h-full w-1/3" />
		</div>
	);
}

// #871: the notice of a lock fades from its side's colour, with no stripe.
// The strongest end keeps AA contrast for its text (checked by a test).
const GRADIENT = {
	blue: "from-side-blue/25",
	red: "from-side-red/25",
} as const;

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function BroadcastScene() {
	const { lock, options, view } = useDraftSession();
	const reduced = useReducedMotion();
	const { t } = useTranslation();
	const caption = useRef<HTMLSpanElement>(null);
	// Roles no longer replays the last pick of the board (#432).
	const current =
		lock?.game === view?.game && view?.phase !== "roles" ? lock : null;
	useLayoutEffect(() => {
		if (!current || reduced || !caption.current?.animate) return;
		const entrance = animate(
			[caption.current],
			{ opacity: [0, 1], transform: ["translateY(8px)", "translateY(0px)"] },
			{
				delay: pacing.captionDelayMs / 1000,
				duration: pacing.captionEnterMs / 1000,
				ease: pacing.ease,
			},
		);
		return () => entrance.complete();
	}, [current, reduced]);
	const side = current
		? current.team === view?.blue.team
			? "blue"
			: "red"
		: undefined;
	const team = current ? teamName(options, current.team) : "";
	const champion = current?.champion
		? championLabel(options, current.champion)
		: "";
	const message = !current
		? ""
		: t(
				current.champion
					? `draft.broadcast.${current.action}`
					: "draft.broadcast.skip",
				{ team, champion },
			);
	return (
		<>
			<div
				data-draft-lock={current?.position}
				data-lock-action={current?.champion ? current.action : undefined}
				data-side={side}
				className={`relative min-w-0 overflow-hidden ${current ? `bg-panel bg-linear-to-r to-transparent px-3 py-1 ${GRADIENT[side ?? "blue"]}` : "w-0"}`}
			>
				<span
					role="status"
					aria-label={t("draft.broadcast.label")}
					aria-atomic="true"
					className="sr-only"
				>
					{message}
				</span>
				{current && (
					<div aria-hidden="true" className="flex items-center gap-2">
						{current.champion && (
							<span data-lock-champion className="flex">
								<ChampionPortrait id={current.champion} size="ban" />
							</span>
						)}
						<div className="grid min-w-0 flex-1">
							<strong className="truncate font-display text-lg leading-tight">
								{champion || team}
							</strong>
							<span
								key={`${current.position}-${reduced}`}
								ref={caption}
								className="text-xs text-muted"
							>
								{current.champion
									? t(`draft.broadcast.caption.${current.action}`, { team })
									: t("draft.broadcast.noBan")}
							</span>
						</div>
						<span data-lock-team className="flex">
							<TeamCrest
								id={current.team}
								name={team}
								className="size-8 shrink-0 object-contain"
							/>
						</span>
					</div>
				)}
				{!reduced && <Sweep position={current?.position} />}
			</div>
		</>
	);
}
