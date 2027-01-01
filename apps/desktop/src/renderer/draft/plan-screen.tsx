import {
	CONTRACT_VERSION,
	type MatchPlan,
	type TeamStrategy,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { LucideIcon } from "lucide-react";
import {
	Clock,
	Crosshair,
	Crown,
	Dices,
	Flame,
	Gauge,
	Hourglass,
	Play,
	Rabbit,
	Scale,
	ShieldCheck,
	Split,
	Sunrise,
	Swords,
	Target,
	Turtle,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MapIcon } from "../assets/map-icon";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { CompositionPlans } from "./composition-plans";
import { useDraftSession } from "./session";
import { TeamProfile } from "./team-profile";
import { WinProbability } from "./win-probability";

/** The three levers, with each option's icon, in the order shown. */
const levers = [
	{
		lever: "tempo",
		icon: Gauge,
		options: [
			{
				value: "slow",
				icon: Turtle,
				label: "draft.plan.tempo.slow",
				hint: "draft.plan.tempo.slow.hint",
			},
			{
				value: "balanced",
				icon: Scale,
				label: "draft.plan.tempo.balanced",
				hint: "draft.plan.tempo.balanced.hint",
			},
			{
				value: "fast",
				icon: Rabbit,
				label: "draft.plan.tempo.fast",
				hint: "draft.plan.tempo.fast.hint",
			},
		],
	},
	{
		lever: "objectives",
		icon: Target,
		options: [
			{
				value: "dragon",
				icon: Flame,
				objective: "dragon",
				label: "draft.plan.objectives.dragon",
				hint: "draft.plan.objectives.dragon.hint",
			},
			{
				value: "balanced",
				icon: Scale,
				label: "draft.plan.objectives.balanced",
				hint: "draft.plan.objectives.balanced.hint",
			},
			{
				value: "baron",
				icon: Crown,
				objective: "baron",
				label: "draft.plan.objectives.baron",
				hint: "draft.plan.objectives.baron.hint",
			},
		],
	},
	{
		lever: "risk",
		icon: Swords,
		options: [
			{
				value: "safe",
				icon: ShieldCheck,
				label: "draft.plan.risk.safe",
				hint: "draft.plan.risk.safe.hint",
			},
			{
				value: "balanced",
				icon: Scale,
				label: "draft.plan.risk.balanced",
				hint: "draft.plan.risk.balanced.hint",
			},
			{
				value: "risky",
				icon: Dices,
				label: "draft.plan.risk.risky",
				hint: "draft.plan.risk.risky.hint",
			},
		],
	},
] as const;

function Option(props: {
	value: string;
	icon: LucideIcon;
	/** Shows the official objective icon, with `icon` as its fallback. */
	objective?: "dragon" | "baron" | undefined;
	label: string;
	hint: string;
	name: string;
	checked: boolean;
	suggested: boolean;
	onSelect: () => void;
}) {
	const { t } = useTranslation();
	const Icon = props.icon;
	return (
		<label className="press relative cursor-pointer">
			<input
				type="radio"
				name={props.name}
				value={props.value}
				checked={props.checked}
				onChange={props.onSelect}
				className="peer absolute size-px opacity-0"
			/>
			<span className="flex h-full flex-col justify-center gap-[clamp(6px,1vh,14px)] border border-line bg-panel p-[clamp(12px,1.1vw,24px)] text-[clamp(14px,0.95vw,20px)] short:py-2 hover:bg-surface outline-offset-[-2px] peer-checked:border-action peer-checked:bg-surface peer-checked:outline-2 peer-checked:outline-action peer-focus-visible:outline-3 peer-focus-visible:outline-action">
				<span className="flex items-center gap-2 font-bold text-[1.1em]">
					{props.objective ? (
						<MapIcon
							kind={props.objective}
							size="size-[1.25em]"
							fallback={
								<Icon
									aria-hidden="true"
									className="size-[1.25em] text-action"
								/>
							}
						/>
					) : (
						<Icon aria-hidden="true" className="size-[1.25em] text-action" />
					)}
					{props.label}
					{props.suggested && (
						<span className="ml-auto bg-action px-2 py-[2px] font-bold text-[12px] text-on-action">
							{t("draft.plan.suggested")}
						</span>
					)}
				</span>
				<span className="text-muted">{props.hint}</span>
			</span>
		</label>
	);
}

const reasonIcons: Record<string, LucideIcon> = {
	early: Sunrise,
	mid: Clock,
	late: Hourglass,
	engage: Swords,
	poke: Crosshair,
	splitpush: Split,
};

/**
 * Why a lever is suggested: one chip per reason with a keyword and an icon
 * (the icon comes from the id's last part, e.g. `tempo.own.early`). The full
 * sentence is in the tooltip and, hidden, for screen readers.
 */
function Reasons(props: {
	label: string;
	items: { key: string; keyword: string; sentence: string }[];
}) {
	if (props.items.length === 0) return null;
	return (
		<ul
			aria-label={props.label}
			className="mt-2 flex flex-wrap gap-x-2 gap-y-1.5"
		>
			{props.items.map((item) => {
				const Icon = reasonIcons[item.key.split(".").pop() ?? ""] ?? Gauge;
				return (
					<li key={item.key}>
						<Tooltip content={item.sentence} side="bottom">
							<span
								// biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip opens on keyboard focus.
								tabIndex={0}
								className="inline-flex items-center gap-1.5 bg-panel px-2 py-1 text-[clamp(13px,0.95vw,18px)] leading-tight"
							>
								<Icon aria-hidden="true" className="size-[1.1em] text-action" />
								{item.keyword}
								<span className="sr-only">{item.sentence}</span>
							</span>
						</Tooltip>
					</li>
				);
			})}
		</ul>
	);
}

function PlanEditor({ plan }: { plan: MatchPlan }) {
	const { t, i18n } = useTranslation();
	const { sessionId, present, setStrategy, planDraft, setPlanDraft } =
		useDraftSession();
	// Back from the roles (#1283): what the user had chosen for this game.
	const [changes, setChanges] = useState<Partial<TeamStrategy>>(
		planDraft?.game === plan.game ? planDraft.strategy : {},
	);
	const [playing, setPlaying] = useState(false);
	const strategy: TeamStrategy = { ...plan.strategy, ...changes };

	/** Looks up a reason's text by its id and direction; the id itself if the catalog lacks it. */
	const text = (
		kind: "cause" | "keyword",
		cause: MatchPlan["causes"][number],
	) => {
		const key = `draft.plan.${kind}.${cause.key}.${cause.points > 0 ? "up" : "down"}`;
		return i18n.exists(key) ? t(key as never) : String(cause.key);
	};
	/** The reasons of a lever are the causes whose id starts with its name. */
	const reasonsOf = (lever: string) =>
		plan.causes.filter((cause) => cause.key.startsWith(`${lever}.`));

	return (
		<>
			{/* #876: the three levers share the window's height, like the draft board (#503). */}
			<div className="grid min-h-0 flex-[1_1_0px] auto-rows-fr gap-[clamp(12px,2vh,28px)]">
				{levers.map(({ lever, icon: Icon, options: choices }) => (
					<fieldset
						key={lever}
						aria-label={t(`draft.plan.${lever}`)}
						className="m-0 grid min-w-0 grid-cols-[minmax(240px,1.3fr)_3fr] items-stretch gap-x-6 border-0 p-0"
					>
						<div className="min-w-0">
							<h3 className="flex items-center gap-2 font-bold font-display text-[clamp(18px,1.4vw,30px)]">
								<Icon aria-hidden="true" className="size-[1.1em] text-action" />
								{t(`draft.plan.${lever}`)}
							</h3>
							<Reasons
								label={t("draft.plan.why")}
								items={reasonsOf(lever).map((cause) => ({
									key: cause.key,
									keyword: text("keyword", cause),
									sentence: text("cause", cause),
								}))}
							/>
						</div>
						<div
							role="radiogroup"
							aria-label={t(`draft.plan.${lever}`)}
							className="grid grid-cols-3 gap-3"
						>
							{choices.map((choice) => (
								<Option
									key={choice.value}
									value={choice.value}
									icon={choice.icon}
									objective={
										"objective" in choice ? choice.objective : undefined
									}
									label={t(choice.label)}
									hint={t(choice.hint)}
									name={`plan-${lever}`}
									checked={strategy[lever] === choice.value}
									suggested={plan.strategy[lever] === choice.value}
									onSelect={() =>
										setChanges((current) => ({
											...current,
											[lever]: choice.value,
										}))
									}
								/>
							))}
						</div>
					</fieldset>
				))}
			</div>
			<CompositionPlans compositions={plan.compositions}>
				<TeamProfile sessionId={sessionId} strategy={strategy} />
			</CompositionPlans>
			<footer className="flex items-center justify-between gap-6 border-line border-t pt-[14px]">
				<Button
					variant="secondary"
					disabled={playing}
					onClick={() => {
						setPlanDraft({ game: plan.game, strategy });
						present("roles");
					}}
				>
					{t("draft.plan.back")}
				</Button>
				<div className="min-w-0 text-center">
					<WinProbability
						sessionId={sessionId}
						params={{ screen: "plan", strategy }}
					/>
					{plan.causes.length === 0 && (
						<p className="text-[clamp(16px,1.15vw,24px)] leading-snug">
							{t("draft.plan.noReasons")}
						</p>
					)}
				</div>
				<Button
					disabled={playing}
					onClick={() => {
						setPlaying(true);
						setPlanDraft(null);
						setStrategy(strategy);
						present("match");
					}}
				>
					{t("draft.plan.play")}
					<Play aria-hidden="true" className="size-4" />
				</Button>
			</footer>
		</>
	);
}

const noFact = () => false;

/**
 * U12: the user's game plan before each game. The core's suggestion (from both
 * drafts) is preselected and explained; «Play» hands the choice to the match
 * screen, which sends it with `match.play`. The rival's choice is not shown; what
 * both compositions go for is, as their picks are public (#355).
 */
export function PlanScreen() {
	const { sessionId, view, mine } = useDraftSession();
	const query = useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "match.plan", sessionId, params: {} },
		{ affectedBy: noFact },
	);
	if (view?.phase !== "result" || !mine) return null;
	if (query.error) return <CoreErrorMessage error={query.error} />;
	// Until the new answer comes, the cache holds the plan of the map before.
	if (!query.data || query.isStale) return null;
	return <PlanEditor key={`${query.data.game}`} plan={query.data} />;
}
