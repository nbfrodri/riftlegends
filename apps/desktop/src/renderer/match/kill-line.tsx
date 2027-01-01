import type { MatchEvent } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { FeedIcon } from "../assets/feed-icon";
import { GameRoleIcon } from "../assets/game-role-icon";
import { ChampionPortrait } from "../draft/champion-portrait";
import { eventLines, feedLine } from "./classes";
import { type EventPlayer, Participant } from "./event-player";
import { clockTime } from "./playback";

type Kill = MatchEvent["kills"][number];

export const wording = (second: number) => (second % 2 === 0 ? 0 : 1);

/** Role icon and portrait only: the name is read aloud and shown in the tooltip. */
function Assister({
	player,
	id,
}: {
	player: EventPlayer | undefined;
	id: string;
}) {
	const { t } = useTranslation();
	if (!player) return <b data-assister>{id}</b>;
	return (
		<Tooltip content={player.handle}>
			<span
				data-assister
				className="relative inline-flex shrink-0 items-center gap-0.5"
			>
				<GameRoleIcon
					role={player.role}
					size={20}
					label={t(`draft.roles.role.${player.role}`)}
				/>
				<ChampionPortrait
					id={player.champion}
					label={player.championName}
					size="line"
				/>
				<b className="sr-only">{player.handle}</b>
			</span>
		</Tooltip>
	);
}

/** Why the kill pays less: its victim died a short time ago (#2186). */
function Discount({ gold }: { gold: number }) {
	const { t } = useTranslation();
	const text = t("draft.match.play.discount", { gold });
	return (
		<Tooltip content={text}>
			<span data-discount className="inline-flex">
				<FeedIcon kind="gold" />
				<span className="sr-only">{text}</span>
			</span>
		</Tooltip>
	);
}

function PlayLabels({ kill, variant }: { kill: Kill; variant: 0 | 1 }) {
	const { t } = useTranslation();
	return (
		<>
			{kill.firstBlood && <strong>{t("draft.match.play.firstBlood")}</strong>}
			{kill.soloKill && (
				<strong>{t(`draft.match.play.soloKill.${variant}`)}</strong>
			)}
			{kill.spree && (
				<strong>{t(`draft.match.play.spree.${kill.spree}`)}</strong>
			)}
			{kill.shutdown && (
				<strong data-shutdown className="inline-flex items-center gap-1">
					<FeedIcon kind="gold" />
					{t(`draft.match.play.shutdown.${variant}`, { gold: kill.shutdown })}
				</strong>
			)}
			{kill.ace && <strong>{t("draft.match.play.ace")}</strong>}
		</>
	);
}

/**
 * One kill of the feed: its clock (#1272), killer, the feed's kill icon,
 * victim and what the kill meant; the assisters on a line below.
 */
export function KillLine({
	kill,
	at,
	players,
}: {
	kill: Kill;
	/** Second of the game of the kill. */
	at: number;
	players: ReadonlyMap<string, EventPlayer>;
}) {
	const { t } = useTranslation();
	const { killer, victim, assists, multikill } = kill;
	return (
		<div data-kill className={eventLines}>
			<p
				className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 ${feedLine}`}
			>
				{/* One line at 1280 and 1366: long handles are cut (#1272). */}
				<span
					data-kill-core
					className="flex min-w-0 max-w-full flex-nowrap items-center gap-1"
				>
					<time className="shrink-0 text-muted tabular-nums">
						{clockTime(at)}
					</time>
					<Participant player={players.get(killer)} id={killer} truncate />
					<FeedIcon kind="kill" />
					<span className="sr-only">{t("draft.match.killVerb")}</span>
					<Participant
						player={players.get(victim)}
						id={victim}
						truncate
						victim
					/>
				</span>
				{/* By its victim: after the labels it could wrap alone. */}
				{kill.discount && <Discount gold={kill.discount} />}
				{multikill && (
					<strong
						data-multikill
						className="inline-flex items-center gap-1 text-action"
					>
						<FeedIcon kind="kill" />
						{t(`draft.match.multikill.${multikill}`)}
					</strong>
				)}
				<PlayLabels kill={kill} variant={wording(at)} />
			</p>
			{assists.length > 0 && (
				<p
					data-assists
					className={`flex flex-nowrap items-center gap-x-1 ${feedLine}`}
				>
					<span className="shrink-0 text-muted">
						{t("draft.match.assistedBy")}
					</span>
					{assists.map((player) => (
						<Assister key={player} player={players.get(player)} id={player} />
					))}
				</p>
			)}
		</div>
	);
}
