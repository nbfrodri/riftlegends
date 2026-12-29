import type {
	MatchPreview,
	PreviewScore,
	TeamStrategy,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";
import { CONTEST_NAMES, useMatchPreview } from "./match-preview";
import { NamedCrest, TeamCrest } from "./team-crest";

// How strong both drafted teams are in each phase and contest, face to face
// (#1783), with the plan the user has on screen.

/** Under this share of the stronger bar, the lead is clear. */
const CLEAR = 85;

const SIGNS = [
	{ sign: 1, Icon: TrendingUp, tone: "text-good" },
	{ sign: -1, Icon: TrendingDown, tone: "text-bad" },
] as const;

function useCauseNames() {
	const { t } = useTranslation();
	return ({ causes }: PreviewScore, sign: 1 | -1) =>
		causes
			.filter(({ points }) => points * sign > 0)
			.map(({ key }) => t(`draft.match.causeTag.${key}`, { defaultValue: key }))
			.join(", ");
}

/** What weighs the most in a team's bar: in its favour and against. */
function Causes({ team, score }: { team: Team; score: PreviewScore }) {
	const names = useCauseNames();
	return (
		<span className="mt-1 flex items-center gap-2">
			<TeamCrest id={team.id} name={team.name} className="h-5 w-6 shrink-0" />
			<span className="flex flex-wrap gap-x-2.5">
				{SIGNS.map(({ sign, Icon, tone }) => {
					const text = names(score, sign);
					return (
						text && (
							<span key={sign} className={`flex items-center gap-1 ${tone}`}>
								<Icon aria-hidden="true" className="size-3.5 shrink-0" />
								{text}
							</span>
						)
					);
				})}
			</span>
		</span>
	);
}

type Team = MatchPreview["teams"][number];

function ProfileRow(props: {
	name: string;
	teams: MatchPreview["teams"];
	scores: readonly [PreviewScore, PreviewScore];
}) {
	const { t } = useTranslation();
	const names = useCauseNames();
	const { name, teams, scores } = props;
	const [own, rival] = teams;
	const [ours, theirs] = scores;
	// The parts start from different values, so only the two teams compare: the
	// stronger one fills its bar and the other is drawn against it.
	const peak = Math.max(1, ours.total, theirs.total);
	const width = ({ total }: PreviewScore) =>
		Math.max(0, Math.round((100 * total) / peak));
	const label = () => {
		if (ours.total === theirs.total)
			return t("draft.preview.even", { part: name });
		const [ahead, behind] =
			ours.total > theirs.total ? [own, theirs] : [rival, ours];
		return t(
			`draft.preview.ahead.${width(behind) < CLEAR ? "clear" : "slight"}`,
			{ part: name, team: ahead.name },
		);
	};
	const spoken = teams.map((team, index) => {
		const score = scores[index] as PreviewScore;
		const parts = [
			[t("contract.for"), names(score, 1)],
			[t("contract.against"), names(score, -1)],
		].flatMap(([title, text]) => (text ? `${title}: ${text}` : []));
		return `${team.name}. ${parts.join(". ")}.`;
	});
	const bar = (score: PreviewScore, other: PreviewScore, side: string) => (
		<span className="flex bg-surface">
			<span
				data-ahead={score.total > other.total}
				className={`h-2 transition-[width] motion-reduce:transition-none ${side} ${score.total > other.total ? "bg-action" : "bg-muted/70"}`}
				style={{ width: `${width(score)}%` }}
			/>
		</span>
	);
	return (
		<Tooltip
			heading={name}
			extra={
				<>
					<Causes team={own} score={ours} />
					<Causes team={rival} score={theirs} />
				</>
			}
		>
			<div
				role="img"
				aria-label={label()}
				aria-description={spoken.join(" ")}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the tooltip opens on keyboard focus.
				tabIndex={0}
				className="grid grid-cols-[1fr_6.5em_1fr] items-center text-center leading-[1.35]"
			>
				{bar(ours, theirs, "ml-auto")}
				{name}
				{bar(theirs, ours, "")}
			</div>
		</Tooltip>
	);
}

export function TeamProfile({
	sessionId,
	strategy,
}: {
	sessionId: number;
	strategy: TeamStrategy;
}) {
	const { t } = useTranslation();
	const { data, error } = useMatchPreview(sessionId, { strategy });
	if (error) return <CoreErrorMessage error={error} />;
	if (!data?.profile) return <div />;
	const { teams, profile } = data;
	const { phases, contests } = profile;
	const crest = (team: Team) => (
		<NamedCrest id={team.id} name={team.name} className="h-6 w-8" />
	);
	return (
		<section
			aria-label={t("draft.preview.profile")}
			className="grid content-start gap-2 text-[clamp(13px,0.95vw,18px)]"
		>
			<div className="flex justify-between">
				{teams.map((team) => (
					<span key={team.id}>{crest(team)}</span>
				))}
			</div>
			<div className="grid">
				{phases.map(({ part, own, rival }) => (
					<ProfileRow
						key={part}
						name={t(`draft.preview.phase.${part}`)}
						scores={[own, rival]}
						teams={teams}
					/>
				))}
			</div>
			<div className="grid">
				{contests.map(({ part, own, rival }) => (
					<ProfileRow
						key={part}
						name={t(CONTEST_NAMES[part])}
						scores={[own, rival]}
						teams={teams}
					/>
				))}
			</div>
		</section>
	);
}
