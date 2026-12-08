import type { DraftView } from "@rift-legends/contracts";
import { useReducedMotion } from "@rift-legends/ui-kit/lib/use-reduced-motion";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { teamName, useDraftSession } from "../draft/session";
import { sideColors } from "./classes";
import { TeamLogo } from "./team-logo";

const revealDelay = 180;

function LoadingTeam({
	side,
	id,
	name,
}: {
	side: "blue" | "red";
	id: string;
	name: string;
}) {
	return (
		<div
			data-side={side}
			className="grid min-w-0 content-center justify-items-center gap-4 border border-line bg-panel p-5 text-(--side)"
		>
			<TeamLogo id={id} name={name} className="size-[clamp(64px,12vh,112px)]" />
			<p className="w-full truncate text-center font-bold font-display text-[clamp(16px,1.8vw,26px)] tracking-heading">
				{name}
			</p>
		</div>
	);
}

export function MatchLoading({
	entry,
	game,
}: {
	entry: DraftView;
	game: number;
}) {
	const { t } = useTranslation();
	const { options } = useDraftSession();
	const reduced = useReducedMotion();
	const [visible, setVisible] = useState(false);
	useEffect(() => {
		const timer = window.setTimeout(() => setVisible(true), revealDelay);
		return () => window.clearTimeout(timer);
	}, []);

	const label = t("draft.match.loading");
	const { blue, red } = entry;
	return (
		<div className="grid min-h-0 flex-1 place-items-center px-6 py-4">
			<div
				className={`grid w-full max-w-[64rem] grid-cols-[1fr_0.85fr_1fr] gap-3 ${sideColors}`}
			>
				{visible && (
					<LoadingTeam
						side="blue"
						id={blue.team}
						name={teamName(options, blue.team)}
					/>
				)}
				<div
					className={`col-start-2 grid min-w-0 content-center gap-4 text-center ${visible ? "border border-line bg-panel px-5 py-7" : ""}`}
				>
					{visible && (
						<h1 className="font-bold font-display text-[clamp(22px,2.4vw,36px)] leading-tight tracking-heading">
							{t("draft.score.game", { game })}
						</h1>
					)}
					<p
						className={visible ? "text-sm text-muted" : "sr-only"}
						role="status"
					>
						{label}
					</p>
					{visible && (
						<div
							role="progressbar"
							aria-label={label}
							className="h-1 w-full overflow-hidden bg-line"
						>
							{reduced ? (
								<div className="mx-auto h-full w-1/4 bg-action" />
							) : (
								<motion.div
									className="h-full w-1/4 bg-action"
									initial={{ transform: "translateX(-100%)" }}
									animate={{ transform: "translateX(400%)" }}
									transition={{
										duration: 1.2,
										ease: "linear",
										repeat: Infinity,
									}}
								/>
							)}
						</div>
					)}
				</div>
				{visible && (
					<LoadingTeam
						side="red"
						id={red.team}
						name={teamName(options, red.team)}
					/>
				)}
			</div>
		</div>
	);
}
