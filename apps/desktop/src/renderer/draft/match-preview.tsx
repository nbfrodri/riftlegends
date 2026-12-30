import {
	CONTRACT_VERSION,
	type MatchPreview,
	type Personality,
	type PreviewContest,
	type PreviewExtremes,
	type PreviewPlayer,
	type PreviewTeam,
	type QueryParams,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import {
	Ban,
	Crown,
	Dices,
	Flame,
	Hourglass,
	Layers,
	type LucideIcon,
	Scale,
	Shuffle,
	Split,
	Swords,
	Target,
	TrendingUp,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCoreQuery } from "../core";
import { levelFill, levelOf } from "../level-scale";
import { LevelBar, PlayerPortrait } from "./board/player-card";
import { useCoachLabel } from "./coach-label";

// What the next game already counts with, before it is played (#1783).

const never = () => false;

export const useMatchPreview = (
	sessionId: number,
	params: QueryParams<"match.preview"> = {},
) =>
	useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "match.preview", sessionId, params },
		// The shared rule of the view says when it changes.
		{ affectedBy: never, keepPrevious: true },
	);

export const CONTEST_NAMES = {
	lane: "draft.match.lane",
	jungle: "draft.roles.role.jungle",
	fight: "draft.match.kind.fight",
	objective: "draft.match.causeTag.objectiveControl",
	siege: "draft.match.kind.siege",
} as const satisfies Record<PreviewContest, string>;

type Attribute = "experience" | "resilience";

function PressedPlayer({
	attribute,
	player: { id, handle, value },
	place,
	compact,
}: {
	attribute: Attribute;
	player: PreviewPlayer;
	place: "best" | "worst" | "same";
	compact: boolean;
}) {
	const { t } = useTranslation();
	return (
		<Tooltip
			focusable
			heading={handle}
			content={t(`draft.preview.${place}`, {
				attribute: t(`draft.preview.attr.${attribute}`),
				value,
			})}
		>
			<span
				className={`grid ${compact ? "" : "w-[clamp(48px,4vw,92px)]"} justify-items-center gap-1 text-[clamp(12px,0.85vw,16px)] leading-tight`}
			>
				<PlayerPortrait
					id={id}
					handle={handle}
					size="h-[clamp(48px,7vh,80px)] w-[clamp(40px,3.8vw,68px)]"
				/>
				{!compact && <span className="max-w-full truncate">{handle}</span>}
				<LevelBar
					slot="level-bar"
					value={value}
					fill={levelFill[levelOf(value)]}
					className="h-1.5 w-full"
				/>
			</span>
		</Tooltip>
	);
}

/** Who has the most and the least of the attribute that counts, face to face. */
export function PressedPlayers({
	attribute,
	players: { best, worst },
	compact = false,
}: {
	attribute: Attribute;
	players: PreviewExtremes;
	/** Without their names, which stay in the tooltips. */
	compact?: boolean;
}) {
	return (
		<div className="flex justify-center gap-2">
			<PressedPlayer
				attribute={attribute}
				player={best}
				place={worst ? "best" : "same"}
				compact={compact}
			/>
			{worst && (
				<PressedPlayer
					attribute={attribute}
					player={worst}
					place="worst"
					compact={compact}
				/>
			)}
		</div>
	);
}

const PERSONALITY_ICONS: Record<Personality, LucideIcon> = {
	balanced: Scale,
	meta: TrendingUp,
	comfort: Crown,
	counterpick: Swords,
	pocket: Dices,
	architect: Layers,
	early: Flame,
	scaling: Hourglass,
	flex: Shuffle,
	"star-ban": Target,
	"pool-drain": Ban,
	"side-lane": Split,
};

export function RivalCoach({ coach }: Pick<MatchPreview, "coach">) {
	const { t } = useTranslation();
	const { style, level, note } = useCoachLabel(coach);
	const Icon = PERSONALITY_ICONS[coach.personality];
	return (
		<Tooltip focusable heading={style} content={note}>
			<span className="inline-flex items-center gap-2 text-[15px]">
				<span className="text-muted">{t("draft.preview.coach")}</span>
				<b>{coach.name}</b>
				<Icon aria-hidden="true" className="size-4 text-action" />
				<span>{style}</span>
				<span className="tabular-nums">{level}</span>
			</span>
		</Tooltip>
	);
}

/** How well the coach who lost the last game adapts, and what he adjusts. */
export function CoachAdaptation({
	adaptation: { rating, contest },
}: {
	adaptation: NonNullable<MatchPreview["adaptation"]>;
}) {
	const { t } = useTranslation();
	const level = levelOf(rating);
	const name = t(CONTEST_NAMES[contest]);
	return (
		<Tooltip
			focusable
			content={t("draft.preview.adaptationNote", { contest: name })}
		>
			<span className="grid w-fit gap-1 text-[clamp(13px,0.9vw,17px)] leading-tight">
				{t("draft.preview.adaptation", {
					level: t(`draft.preview.level.${level}`),
					contest: name,
				})}
				<LevelBar
					slot="level-bar"
					value={rating}
					fill={levelFill[level]}
					className="h-1.5 w-full"
				/>
			</span>
		</Tooltip>
	);
}

/**
 * In its card of «Lado y orden»: which attributes weigh on a team, and on whom.
 * Each one goes beside what the card says, which stays in the middle (#2229):
 * a lone one on the right, two on both sides. The card sizes `--aside`.
 */
export function TeamPressure({
	stage,
	team: { experience, resilience },
}: {
	stage: MatchPreview["stage"];
	team: PreviewTeam;
}) {
	const { t } = useTranslation();
	const weighing = [
		stage !== "regular" && experience
			? {
					attribute: "experience" as const,
					players: experience,
					reason: t(`draft.preview.${stage}`),
				}
			: null,
		resilience
			? {
					attribute: "resilience" as const,
					players: resilience,
					reason: t("draft.preview.slump"),
				}
			: null,
	].filter((block) => block !== null);
	const compact = weighing.length === 2;
	return weighing.map(({ attribute, players, reason }, index) => (
		<div
			key={attribute}
			data-aside=""
			className={`${compact && index === 0 ? "col-start-1" : "col-start-3"} row-start-1 grid w-(--aside) justify-items-center gap-1.5 text-[clamp(13px,0.9vw,17px)]`}
		>
			<p className="max-w-[22ch] text-balance text-center leading-tight">
				{compact ? t(`draft.preview.attr.${attribute}`) : reason}
			</p>
			<PressedPlayers
				attribute={attribute}
				players={players}
				compact={compact}
			/>
		</div>
	));
}
