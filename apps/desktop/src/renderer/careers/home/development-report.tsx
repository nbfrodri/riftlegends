import {
	AGE_GROUPS,
	type CareerOverview,
	type ContentDatabase,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { ChartNoAxesColumn } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	AGE_GROUP_KEYS,
	useAgeGroupName,
} from "../../database/card/age-stages";
import { CardFrame } from "../../database/card/card-frame";
import {
	Causes,
	ChangeArrow,
	changeColor,
	changesOf,
	useChangeWords,
} from "../../database/card/development";
import { PlayerPortrait } from "../../draft/board/player-card";
import type { HomeAlert } from "./alerts";
import type { OpenPlayerCard } from "./player-alerts";

// What the preseason made of the squad (plan 16, §6): who is better and who is
// worse, by their level, and each figure that changed under its group of age.

type Player = ContentDatabase["players"][number];
/** Somebody the last preseason changed. */
interface Changed {
	readonly player: Player;
	readonly development: NonNullable<Player["development"]>;
	/** Of his level. */
	readonly gain: number;
}

/** The user's players that changed, whoever gained most first. */
const changedIn = (players: readonly Player[], team: string): Changed[] =>
	players
		.flatMap((player) => {
			const { development, level } = player;
			return player.team === team && development?.last
				? [{ player, development, gain: level - development.last.levelBefore }]
				: [];
		})
		.sort((a, b) => b.gain - a.gain || b.player.level - a.player.level);

/** The alert of the preseason and, once it is pressed, the report it opens. */
export function useDevelopmentReport(
	home: CareerOverview,
	content: ContentDatabase | undefined,
	openPlayer: OpenPlayerCard,
): { alerts: HomeAlert[]; report: ReactNode } {
	const { t } = useTranslation();
	const [trigger, setTrigger] = useState<HTMLElement | null>(null);
	const squad =
		home.preseason && !home.sacked && content
			? changedIn(content.players, home.team)
			: [];
	if (!squad.length) return { alerts: [], report: null };
	return {
		alerts: [
			{
				key: "development",
				picture: <ChartNoAxesColumn className="size-7 text-action" />,
				text: t("development.title"),
				open: setTrigger,
			},
		],
		report: trigger && (
			<Report
				squad={squad}
				trigger={trigger}
				openPlayer={openPlayer}
				onClose={() => setTrigger(null)}
			/>
		),
	};
}

/** The tallest a row gets, in px: a short squad does not fill the window. */
const ROW = 122;

function Report({
	squad,
	trigger,
	openPlayer,
	onClose,
}: {
	squad: readonly Changed[];
	trigger: HTMLElement;
	openPlayer: OpenPlayerCard;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const groupName = useAgeGroupName();
	const title = t("development.title");
	return (
		<CardFrame
			label={title}
			closeLabel={t("career.meeting.close")}
			trigger={trigger}
			onClose={onClose}
		>
			{(close) => (
				<div className="flex min-w-0 flex-1 flex-col gap-3 px-6 py-5">
					<div className="flex items-center justify-between">
						<h2 className="font-bold font-display text-[26px] leading-none tracking-heading">
							{title}
						</h2>
						{close}
					</div>
					<div className="scroll-edge min-h-0 flex-1">
						<table
							className="w-full table-fixed border-collapse"
							style={{ height: `min(100%, ${squad.length * ROW + 28}px)` }}
						>
							<thead>
								<tr className="h-7 text-left text-[14px] text-muted">
									<th scope="col" className="w-[230px]">
										<span className="sr-only">{t("market.column.player")}</span>
									</th>
									<th scope="col" className="w-[140px]">
										<span className="sr-only">{t("market.column.rating")}</span>
									</th>
									{AGE_GROUP_KEYS.map((group) => (
										<th key={group} scope="col" className="font-semibold">
											{groupName(group)}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{squad.map((changed) => (
									<Row
										key={changed.player.id}
										{...changed}
										openPlayer={openPlayer}
									/>
								))}
							</tbody>
						</table>
					</div>
				</div>
			)}
		</CardFrame>
	);
}

function Row({
	player,
	development,
	gain,
	openPlayer,
}: Changed & { openPlayer: OpenPlayerCard }) {
	const { t } = useTranslation();
	const { id, handle, level } = player;
	const changes = changesOf(development, t);
	return (
		// Focus stays on the row: the arrow keys go along its tooltips.
		<tr
			tabIndex={0}
			className="border-line border-t outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-action"
		>
			<th scope="row" className="py-1 text-left">
				<button
					type="button"
					className="press flex w-full cursor-pointer items-center gap-3 font-bold text-[18px] hover:text-action focus-visible:outline-2 focus-visible:outline-action"
					onClick={(event) =>
						openPlayer({
							player: id,
							trigger: event.currentTarget,
							view: "attributes",
						})
					}
				>
					<span aria-hidden>
						<PlayerPortrait id={id} handle={handle} size="h-15 w-12" />
					</span>
					{handle}
				</button>
			</th>
			<td>
				<span className="flex items-end gap-2">
					{/* Without the colour of its scale: here it is for what changed. */}
					<span className="font-bold font-display text-[34px] tabular-nums leading-[0.85] tracking-[-0.04em]">
						{level}
					</span>
					{gain !== 0 && <Gain gain={gain} before={level - gain} />}
				</span>
			</td>
			{AGE_GROUP_KEYS.map((group) => (
				<td key={group}>
					<Figures player={player} group={group} changes={changes} />
				</td>
			))}
		</tr>
	);
}

function Gain({ gain, before }: { gain: number; before: number }) {
	const { t } = useTranslation();
	const label = t("development.before", { level: before });
	return (
		<Tooltip content={label}>
			<span
				role="img"
				aria-label={label}
				data-row-tooltip
				className={cn(
					"flex items-center font-bold text-[18px] tabular-nums leading-none",
					changeColor(gain > 0),
				)}
			>
				<ChangeArrow up={gain > 0} size={18} />
				{Math.abs(gain)}
			</span>
		</Tooltip>
	);
}

/** The new figures of a group, which all move the same way, after its arrow. */
function Figures({
	player: { attributes },
	group,
	changes,
}: {
	player: Player;
	group: keyof typeof AGE_GROUPS;
	changes: ReturnType<typeof changesOf>;
}) {
	const { t } = useTranslation();
	const words = useChangeWords();
	const moved = AGE_GROUPS[group].flatMap((key) => {
		const change = changes.get(key);
		return change ? [{ key, change }] : [];
	});
	const [first] = moved;
	if (!first) return null;
	return (
		<span className="flex items-center gap-1.5">
			<ChangeArrow up={first.change.up} size={24} />
			<span className="grid grid-cols-[repeat(4,auto)] text-[16px]">
				{moved.map(({ key, change }) => {
					const name = t(`draft.board.attr.${key}`);
					const value = attributes[key];
					return (
						<Tooltip
							key={key}
							heading={name}
							extra={<Causes change={change} />}
						>
							<span
								role="img"
								aria-label={words.title(name, value, change.up)}
								aria-description={words.causes(change)}
								data-row-tooltip
								className={cn(
									"px-1 py-0.5 font-semibold tabular-nums leading-tight",
									changeColor(change.up),
								)}
							>
								{value}
							</span>
						</Tooltip>
					);
				})}
			</span>
		</span>
	);
}
