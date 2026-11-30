import { cn } from "@rift-legends/ui-kit/lib/utils";
import { LeagueLogo } from "../../assets/league-logo";
import { TeamCrest } from "../../draft/team-crest";
import type { TeamNames } from "../bracket/bracket-card";

// The stage of the draw ceremony (#742): the ball just drawn, large, with
// where it goes; before the first ball, the pot that is next; at the end, the
// competition. The ball rises here from its pot and travels on to its slot
// (#714, `draw-ball.ts`). The polite region of the dialog already says all of
// it, so the stage is hidden from readers.

export type StageShow =
	| { kind: "next"; origin: string; caption: string }
	| {
			kind: "team";
			id: string;
			team: TeamNames;
			origin: string;
			to: string;
	  }
	| { kind: "done"; logo: string; competition: string; text: string };

const CAPTION =
	"font-semibold text-[clamp(11px,1.7vh,13px)] text-muted uppercase";

export function DrawStage({
	show,
	reasons,
}: {
	show: StageShow;
	/** The rules this ball breaks, in words (D2). */
	reasons: readonly string[];
}) {
	return (
		<div
			data-stage=""
			aria-hidden="true"
			className={cn(
				"flex min-h-[clamp(220px,40vh,340px)] min-w-0 flex-col items-center justify-center gap-[clamp(6px,1.4vh,14px)] rounded-control border bg-canvas px-[clamp(12px,1.4vw,24px)] py-[clamp(10px,2vh,20px)] text-center",
				reasons.length ? "border-warn" : "border-line",
			)}
		>
			{show.kind === "next" && (
				<>
					<p className={CAPTION}>{show.caption}</p>
					<p className="font-bold font-display text-[clamp(26px,5.4vh,44px)] uppercase leading-none tracking-heading">
						{show.origin}
					</p>
				</>
			)}
			{show.kind === "team" && (
				<>
					<p data-stage-text="" className={CAPTION}>
						{show.origin}
					</p>
					<span data-stage-crest={show.id} className="inline-flex shrink-0">
						<TeamCrest
							id={show.id}
							name={show.team.name}
							className="size-[clamp(64px,14vh,120px)]"
						/>
					</span>
					<p
						data-stage-text=""
						className="line-clamp-2 max-w-full font-bold font-display text-[clamp(18px,3.4vh,28px)] leading-tight tracking-heading"
					>
						{show.team.name}
					</p>
					{show.team.league && (
						<p
							data-stage-text=""
							className="flex items-center gap-2 text-[clamp(12px,1.9vh,15px)] text-muted"
						>
							<span aria-hidden="true" className="inline-flex">
								<LeagueLogo
									id={show.team.league}
									name={show.team.league}
									className="size-5"
								/>
							</span>
							<span>{show.team.league}</span>
						</p>
					)}
					<p
						data-stage-text=""
						className="font-semibold text-[clamp(14px,2.3vh,19px)] text-action"
					>
						{show.to}
					</p>
				</>
			)}
			{show.kind === "done" && (
				<>
					<LeagueLogo
						id={show.logo}
						name={show.competition}
						className="size-[clamp(56px,11vh,96px)]"
					/>
					<p className="font-bold font-display text-[clamp(20px,3.8vh,32px)] uppercase leading-none tracking-heading">
						{show.text}
					</p>
				</>
			)}
			{reasons.map((reason) => (
				<p key={reason} className="max-w-full text-[13px] text-warn">
					{reason}
				</p>
			))}
		</div>
	);
}
