import type { DraftView } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { teamsInOrder } from "../series-order";
import { SeriesWins } from "./series-wins";
import { teamName, useDraftSession } from "./session";
import { winsOf } from "./session-facts";
import type { DraftStage } from "./stages";
import { TeamCrest } from "./team-crest";

// The crest's fixed box, shrunk to the score's line. The match screen has its
// own crests in the team totals, so its score shows none.
const crest = "shrink-0 [&_img]:h-8 [&_img]:w-11 [&_svg]:h-8 [&_svg]:w-11";

type ScoreView = Pick<DraftView, "wins" | "game"> & {
	phase?: DraftView["phase"];
	blue: { team: string };
	red: { team: string };
};

const SIDE_TEXT = { blue: "text-side-blue", red: "text-side-red" } as const;

function Score({ view, stage }: { view: ScoreView | null; stage: DraftStage }) {
	const { t } = useTranslation();
	const { options, mine, rules } = useDraftSession();
	if (!view) return null;
	// In the side phase the core points to the next game but keeps the last draft.
	const showingResult = view.phase === "side" && stage === "result";
	const neutral = view.phase === "side" && !showingResult;
	const { blue, red } = view;
	// #1499: the user's team on the left for the whole series; the map's side
	// is the colour of each name and lane.
	const [left, right] = teamsInOrder(
		rules?.teams ?? [blue.team, red.team],
		mine,
	);
	const sideOf = (team: string) =>
		neutral ? null : team === blue.team ? "blue" : "red";
	const colour = (team: string) => {
		const side = sideOf(team);
		return side ? SIDE_TEXT[side] : "";
	};
	const wins = (team: string) => (rules ? winsOf(view.wins, rules, team) : 0);
	return (
		<fieldset
			aria-label={t("draft.score.label")}
			className="m-0 grid min-w-0 border-0 p-0 grid-cols-[1fr_auto_1fr] items-center gap-x-3 text-center"
		>
			<span className="flex min-w-0 items-center justify-end gap-2 font-bold">
				<Tooltip content={teamName(options, left)}>
					<span className={`truncate ${colour(left)}`}>
						{teamName(options, left)}
					</span>
				</Tooltip>
				{stage !== "match" && (
					<span className={`${crest} ${colour(left)}`}>
						<TeamCrest id={left} name={teamName(options, left)} />
					</span>
				)}
			</span>
			{rules ? (
				<SeriesWins
					format={rules.format}
					left={{
						name: teamName(options, left),
						wins: wins(left),
						side: sideOf(left),
					}}
					right={{
						name: teamName(options, right),
						wins: wins(right),
						side: sideOf(right),
					}}
				/>
			) : (
				<span />
			)}
			<span className="flex min-w-0 items-center gap-2 font-bold">
				{stage !== "match" && (
					<span className={`${crest} ${colour(right)}`}>
						<TeamCrest id={right} name={teamName(options, right)} />
					</span>
				)}
				<Tooltip content={teamName(options, right)}>
					<span className={`truncate ${colour(right)}`}>
						{teamName(options, right)}
					</span>
				</Tooltip>
			</span>
			<small className="col-span-3 mt-1 text-muted">
				{t("draft.score.game", {
					game: showingResult ? view.game - 1 : view.game,
				})}
			</small>
		</fieldset>
	);
}

/** Breadcrumb, title and series score, as in the approved mockups. */
export function PageHeader({
	stage,
	score,
	children,
}: {
	stage: DraftStage;
	score?: ScoreView;
	children?: ReactNode;
}) {
	const { view, inSeason } = useDraftSession();
	const { t } = useTranslation();
	// #572: the title and the side content keep their width; long team names
	// in the score are cut instead of wrapping the title.
	return (
		<header
			className={
				stage === "match" ||
				stage === "draft" ||
				stage === "roles" ||
				stage === "side"
					? "grid grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center gap-4"
					: "flex items-center justify-between gap-4"
			}
		>
			<div>
				<nav aria-label={t("draft.crumb.label")}>
					<ol className="mb-1 flex items-center gap-2 text-[13px] text-muted short:mb-0">
						<li>{inSeason?.crumb ?? t("draft.crumb.root")}</li>
						<li aria-hidden="true">
							<ChevronRight className="size-3.5" />
						</li>
						<li aria-current="page">
							{stage === "match" && score
								? t("draft.score.game", { game: score.game })
								: t(`draft.stage.${stage}.crumb`)}
						</li>
					</ol>
				</nav>
				<h1
					className={`font-bold font-display leading-none tracking-heading ${stage === "match" ? "text-[clamp(32px,3vw,48px)]" : "text-[clamp(29px,2.5vw,48px)]"}`}
				>
					{stage === "match"
						? t("draft.match.title")
						: t(`draft.stage.${stage}.title`)}
				</h1>
			</div>
			<Score view={score ?? view} stage={stage} />
			{children}
		</header>
	);
}
