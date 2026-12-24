import type { CareerOverview } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { competitionName } from "../../competition/names";
import type { SeasonOverview } from "../../competition/season";
import { whereText } from "../../competition/team/team-text";
import { TeamCrest } from "../../draft/team-crest";
import { ObjectiveLogos } from "../objective-logos";
import { objectiveScope } from "../objective-text";
import { type HeroSize, heroPanel } from "./next-series";
import { PlayedSeries } from "./played-series";
import { figure, small } from "./section";

type Objective = CareerOverview["objectives"][number];

/** The final stop (A4): the season is over and how the board's goals went. */
export function SeasonOver({
	home,
	season,
	size,
	teamName,
}: {
	home: CareerOverview;
	season: SeasonOverview;
	size: HeroSize;
	teamName: (id: string) => string;
}) {
	const { t } = useTranslation();
	const { objectives, recent, team, year } = home;
	const met = objectives.filter(({ status }) => status === "met").length;
	return (
		<section
			aria-label={t("career.home.summary")}
			className={cn(heroPanel, "grid shrink-0 gap-[clamp(10px,1.8vh,24px)]")}
		>
			<div className="flex items-center gap-[clamp(14px,1.8vw,36px)]">
				<span aria-hidden="true" className="shrink-0">
					<TeamCrest
						id={team}
						name={teamName(team)}
						className="h-[clamp(64px,11.5vh,140px)] w-[clamp(72px,7vw,150px)]"
					/>
				</span>
				<div className="grid min-w-0 gap-[clamp(6px,1.1vh,14px)]">
					<h2 className="font-bold font-display text-[clamp(26px,2.7vw,54px)] leading-[1.15] tracking-[-0.03em]">
						{t("career.home.over", { year })}
					</h2>
					{objectives.length > 0 && (
						<p className="text-[clamp(15px,1.2vw,22px)]">
							{t("career.home.overSummary", { met, total: objectives.length })}
						</p>
					)}
				</div>
			</div>
			{objectives.length > 0 && (
				<ul
					aria-label={t("career.home.results")}
					className="grid auto-cols-fr grid-flow-col gap-[clamp(4px,0.5vw,10px)]"
				>
					{objectives.map((objective) => (
						<Result key={objective.id} objective={objective} size={size} />
					))}
				</ul>
			)}
			{recent.length > 0 && (
				<PlayedSeries
					label={t("career.home.recent")}
					series={recent}
					year={year}
					where={(series) => whereText(t, season, series)}
					teamName={teamName}
				/>
			)}
		</section>
	);
}

/** The place in a competition with an objective, or whether it was reached. */
function Result({ objective, size }: { objective: Objective; size: HeroSize }) {
	const { t } = useTranslation();
	const place = () => {
		if (objective.kind === "placement" && objective.placement)
			return t("career.home.place", { n: objective.placement });
		return t(objective.status === "met" ? "career.home.in" : "career.home.out");
	};
	const where = () => {
		if (objective.kind === "placement") return objectiveScope(t, objective);
		const events = objective.qualified ? [objective.qualified] : objective.to;
		return events.map((id) => competitionName(t, id)).join(", ");
	};
	return (
		<li className="grid min-w-0 content-center justify-items-center gap-[clamp(4px,0.9vh,12px)] bg-surface px-2 py-[clamp(8px,1.6vh,22px)] text-center">
			{/* With alerts, the logo stands beside the place, not over it. */}
			<div
				className={cn(
					"grid justify-items-center gap-[inherit]",
					size === "tight" && "flex items-center gap-2",
				)}
			>
				<ObjectiveLogos objective={objective} />
				<b
					className={cn(
						"text-[clamp(20px,1.9vw,36px)]",
						figure,
						objective.status === "met" ? "text-good" : "text-bad",
					)}
				>
					{place()}
				</b>
			</div>
			<span className={cn(small, "leading-tight")}>{where()}</span>
		</li>
	);
}
