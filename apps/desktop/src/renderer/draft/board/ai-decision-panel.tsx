import {
	draftFacts,
	ROLES,
	type Role,
	type SeriesOptions,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { Ban, Minus, Plus } from "lucide-react";
import { memo, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { useFacts } from "../../core";
import { ChampionPortrait } from "../champion-portrait";
import { championLabel, teamName } from "../session";
import { NamedCrest } from "../team-crest";
import { FACTOR_LABEL, Factors } from "./factors";
import { InspectionPanel } from "./player-card";

type Decision = Extract<
	ReturnType<typeof draftFacts.schema.parse>,
	{ type: "ai.decided" }
>;
type Alternative = Decision["alternatives"][number];

export const AI_PANEL_ID = "ai-read";
const OPEN_PREFERENCE = "riftlegends.draft.aiPanel.open";
// Scores are fixed point per 10,000: half a point apart is a close call.
const CLOSE_GAP = 5_000;

function storedOpen() {
	try {
		return localStorage.getItem(OPEN_PREFERENCE) === "true";
	} catch {
		return false;
	}
}

export function useAiPanelOpen() {
	const [open, setOpen] = useState(storedOpen);
	useEffect(() => {
		try {
			localStorage.setItem(OPEN_PREFERENCE, String(open));
		} catch {
			// The panel still works if the preference cannot be saved.
		}
	}, [open]);
	return [open, setOpen] as const;
}

/** Why an option the AI weighed ranked behind its choice, in words. */
const behindOf = (alternative: Alternative, chosen: Decision) => {
	if (alternative.total >= chosen.total) return "higher";
	if (alternative.chance === 0) return "outside";
	return chosen.total - alternative.total <= CLOSE_GAP ? "close" : "some";
};

function DecisionEntry({
	decision,
	open,
	options,
	role,
	own,
}: {
	decision: Decision;
	open: boolean;
	options: SeriesOptions;
	role: Role | null;
	/** Made by the user's own coach (plan 59): the reply is the rival's. */
	own: boolean;
}) {
	const { t } = useTranslation();
	const id = useId();
	const { champion, reply } = decision;
	const handle =
		role &&
		options.teams
			.find((team) => team.id === decision.team)
			?.players.find((player) => player.role === role)?.handle;
	return (
		<details open={open} className="group/decision">
			<summary className="flex cursor-pointer list-none items-center gap-2.5 py-2 outline-offset-2 hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-action [&::-webkit-details-marker]:hidden">
				<NamedCrest
					id={decision.team}
					name={teamName(options, decision.team)}
					className="size-6"
				/>
				{champion ? (
					<ChampionPortrait
						id={champion}
						size="ban"
						label={championLabel(options, champion)}
					/>
				) : (
					<span className="grid size-8 shrink-0 place-items-center bg-surface text-muted">
						<Ban aria-hidden="true" className="size-4" />
					</span>
				)}
				<span className="min-w-0 flex-1">
					<span className={`block ${FACTOR_LABEL}`}>
						{t(`draft.aiPanel.action.${decision.action}`)}
					</span>
					<strong className="block truncate">
						{champion
							? championLabel(options, champion)
							: t("draft.aiPanel.skippedBan")}
					</strong>
				</span>
				{role && (
					<span className="flex min-w-0 shrink items-center gap-1.5 text-muted">
						<GameRoleIcon role={role} label={t(`market.role.${role}`)} />
						<span className="truncate">{handle}</span>
					</span>
				)}
				<Plus
					aria-hidden="true"
					className="size-3.5 shrink-0 text-muted group-open/decision:hidden"
				/>
				<Minus
					aria-hidden="true"
					className="hidden size-3.5 shrink-0 text-muted group-open/decision:block"
				/>
			</summary>
			<div className="pb-3 pl-[76px]">
				<Factors action={decision.action} components={decision.components} />
				{reply && (
					<>
						<h4 className={`mt-3 mb-1 ${FACTOR_LABEL}`}>
							{t(own ? "draft.aiPanel.rivalReply" : "draft.aiPanel.reply")}
						</h4>
						<p className="flex items-center gap-2">
							<ChampionPortrait
								id={reply.champion}
								size="compact"
								label={championLabel(options, reply.champion)}
							/>
							<span className="truncate">
								{championLabel(options, reply.champion)}
							</span>
						</p>
					</>
				)}
				{decision.alternatives.length > 0 && (
					<>
						<h4
							id={`${id}-alternatives`}
							className={`mt-3 mb-1 ${FACTOR_LABEL}`}
						>
							{t("draft.aiPanel.alternatives")}
						</h4>
						<ul aria-labelledby={`${id}-alternatives`} className="grid gap-1.5">
							{decision.alternatives.map((alternative) => {
								const name = championLabel(options, alternative.champion);
								const gap = behindOf(alternative, decision);
								return (
									<li
										key={alternative.champion}
										className="flex items-center gap-2"
									>
										<ChampionPortrait
											id={alternative.champion}
											size="compact"
											label={name}
										/>
										<span className="min-w-0">
											<span className="block truncate">{name}</span>
											<Tooltip
												disabled={gap !== "higher"}
												focusable
												content={t("draft.aiPanel.behind.higher")}
											>
												<span className="block text-[12px] text-muted">
													{t(
														`draft.aiPanel.behind.${gap === "higher" ? "equal" : gap}`,
													)}
												</span>
											</Tooltip>
										</span>
									</li>
								);
							})}
						</ul>
					</>
				)}
			</div>
		</details>
	);
}

/** Mounted for the whole draft, including while the explanation is collapsed. */
export const AiDecisionPanel = memo(function AiDecisionPanel({
	game,
	options,
	mine,
	teams,
	open,
	onOpenChange,
	shownBefore = null,
}: {
	game: number;
	options: SeriesOptions;
	mine: string | null;
	/** Picks in player-row order: a pick's row is its player's role. */
	teams: readonly {
		readonly team: string;
		readonly picks: readonly string[];
	}[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Decisions from this position on are still being shown on the board (#1010). */
	shownBefore?: number | null;
}) {
	const { t } = useTranslation();
	const [made, setDecisions] = useState<Decision[]>([]);
	const decisions =
		shownBefore === null
			? made
			: made.filter((decision) => decision.position < shownBefore);
	useFacts((facts) => {
		if (!mine) return;
		for (const fact of facts) {
			if (fact.type !== "ai.decided" || fact.game !== game) continue;
			const parsed = draftFacts.schema.safeParse(fact);
			if (!parsed.success || parsed.data.type !== "ai.decided") continue;
			const decision = parsed.data;
			setDecisions((previous) =>
				previous[0] && previous[0].position >= decision.position
					? previous
					: [decision, ...previous],
			);
		}
	});

	const roleOf = (decision: Decision): Role | null => {
		const { team, action, champion } = decision;
		if (action !== "pick" || !champion) return null;
		const picks = teams.find((side) => side.team === team)?.picks ?? [];
		const row = picks.indexOf(champion);
		if (row >= 0) return ROLES[row] ?? null;
		// Until the board's view catches up, its new picks take the next rows.
		const coming = decisions
			.filter(
				(d) =>
					d.team === team &&
					d.action === "pick" &&
					d.champion &&
					!picks.includes(d.champion),
			)
			.reverse();
		return ROLES[picks.length + coming.indexOf(decision)] ?? null;
	};

	return (
		<InspectionPanel
			id={AI_PANEL_ID}
			title={t("draft.aiPanel.title")}
			note={decisions[0] ? teamName(options, decisions[0].team) : undefined}
			open={open}
			onOpenChange={onOpenChange}
		>
			{decisions.length > 0 ? (
				<ol
					aria-label={t("draft.aiPanel.decisions")}
					className="mt-1 text-[13px]"
				>
					{decisions.map((decision, index) => (
						<li
							key={decision.position}
							className="border-line border-t first:border-t-0"
						>
							<DecisionEntry
								decision={decision}
								open={index === 0}
								options={options}
								role={roleOf(decision)}
								own={decision.team === mine}
							/>
						</li>
					))}
				</ol>
			) : (
				<p className="mt-2 text-[13px] text-muted">
					{t("draft.aiPanel.empty")}
				</p>
			)}
		</InspectionPanel>
	);
});
