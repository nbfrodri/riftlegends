import type { CareerOverview } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Check, Circle, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useActiveSeason } from "../../competition/active-season";
import { competitionName } from "../../competition/names";
import { EnableSacking, Trust } from "../board-trust";
import { FinancesGlance } from "../finances-glance";
import { OpenMeetingButton } from "../meeting-button";
import { ObjectiveLogos } from "../objective-logos";
import { capitalize, objectiveGoal, objectiveScope } from "../objective-text";
import { useOpenOffers } from "../offers";
import { HomeSection, small } from "./section";

// What the board gives and asks (plan 14, I2; plan 30, U1): its trust, the
// money it leaves to spend and its objectives.

type Objective = CareerOverview["objectives"][number];

export function Board({
	session,
	home,
	roomy,
}: {
	session: number;
	home: CareerOverview;
	/** Without alerts, the logos of the objectives grow. */
	roomy: boolean;
}) {
	const { t } = useTranslation();
	const { data: season } = useActiveSeason();
	const idle = useOpenOffers() !== null;
	const standing = () => {
		if (home.board) return <Trust board={home.board} />;
		return home.canEnableSacking && season ? (
			<EnableSacking season={season} busy={!idle} />
		) : null;
	};
	return (
		<HomeSection
			title={t("career.home.board")}
			side={
				<span className="ms-auto">
					<OpenMeetingButton session={session} />
				</span>
			}
		>
			<div className="flex min-h-0 flex-1 flex-col gap-3 bg-panel p-[clamp(10px,1.6vh,20px)]">
				<div className="grid auto-cols-fr grid-flow-col gap-x-[clamp(16px,1.6vw,32px)]">
					{standing()}
					<FinancesGlance session={session} />
				</div>
				<Objectives objectives={home.objectives} roomy={roomy} />
			</div>
		</HomeSection>
	);
}

/** The board's objectives, each with its state in words (I1). */
function Objectives({
	objectives,
	roomy,
}: {
	objectives: readonly Objective[];
	roomy: boolean;
}) {
	const { t } = useTranslation();
	return (
		<section
			aria-label={t("career.home.objectives")}
			className="grid min-h-0 flex-1"
		>
			{objectives.length ? (
				<ul className="grid auto-cols-fr grid-flow-col gap-[2px]">
					{objectives.map((objective) => (
						<ObjectiveTile
							key={objective.id}
							objective={objective}
							roomy={roomy}
						/>
					))}
				</ul>
			) : (
				<p className={cn("text-muted", small)}>{t("career.objectives.none")}</p>
			)}
		</section>
	);
}

const STATES = {
	met: { Icon: Check, tone: "text-good", stroke: 3 },
	missed: { Icon: X, tone: "text-bad", stroke: 3 },
	pending: { Icon: Circle, tone: "text-muted", stroke: 2 },
} as const;

function ObjectiveTile({
	objective,
	roomy,
}: {
	objective: Objective;
	roomy: boolean;
}) {
	const { t, i18n } = useTranslation();
	const { Icon, tone, stroke } = STATES[objective.status];
	const inherited = objective.inherited && objective.status !== "met";
	const grade = objective.kind === "placement" ? objective.grade : undefined;
	const tile = (
		<li className="grid min-w-0 content-between gap-2 bg-surface px-2 py-[clamp(6px,1.1vh,14px)]">
			<div className="grid gap-1 leading-tight">
				<p className={cn("font-semibold", small)}>
					{capitalize(objectiveGoal(t, i18n.language, objective))}
				</p>
				<p
					className={cn(
						"flex gap-1.5 text-[clamp(12px,0.88vw,15px)] text-muted tall:flex-col",
						roomy && "flex-col gap-1",
					)}
				>
					<ObjectiveLogos
						objective={objective}
						className={cn("tall:size-14", roomy ? "size-8" : "size-4")}
					/>
					<span>{detailOf(t, objective)}</span>
				</p>
			</div>
			<div className="grid gap-1">
				<p
					className={cn(
						small,
						"flex items-center gap-1 whitespace-nowrap font-semibold leading-none",
						tone,
					)}
				>
					<Icon
						aria-hidden="true"
						className="size-3.5 shrink-0"
						strokeWidth={stroke}
					/>
					{t(`career.home.status.${objective.status}`)}
				</p>
				{!inherited && grade && (
					<p className="text-[clamp(12px,0.88vw,15px)] text-muted leading-none">
						{t(`career.home.grade.${grade}`)}
					</p>
				)}
				{inherited && (
					<p className="text-[clamp(12px,0.88vw,15px)] text-muted leading-none">
						<span aria-hidden="true">{t("career.home.noTrustLost")}</span>
						<span className="sr-only">{t("career.objectives.inherited")}</span>
					</p>
				)}
			</div>
		</li>
	);
	return inherited ? (
		<Tooltip content={t("career.objectives.inherited")}>{tile}</Tooltip>
	) : (
		tile
	);
}

/** Where the objective is played and, once decided, how it ended. */
function detailOf(t: Translate, objective: Objective) {
	if (objective.kind === "qualify")
		return objective.qualified
			? t("career.home.qualified", {
					event: competitionName(t, objective.qualified),
				})
			: t("career.home.season");
	const scope = objectiveScope(t, objective);
	return objective.status !== "pending" && objective.placement
		? t("career.home.scopePlacement", { scope, n: objective.placement })
		: scope;
}
