import {
	AGE_GROUPS,
	type CareerOverview,
	type ContentDatabase,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { ArrowRight, ChartNoAxesColumn } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	AGE_GROUP_KEYS,
	useAgeGroupName,
} from "../../database/card/age-stages";
import { CardFrame } from "../../database/card/card-frame";
import { sentences } from "../../database/card/card-groups";
import {
	Causes,
	ChangeArrow,
	changeColor,
	changesOf,
	pointsIn,
	sharedCauses,
	useChangeWords,
} from "../../database/card/development";
import { PlayerPortrait } from "../../draft/board/player-card";
import type { HomeAlert } from "./alerts";
import type { OpenPlayerCard } from "./player-alerts";

// What the preseason made of the squad (plan 16, §6): who is better and who is
// worse, by their level, and how each group of age moved.

type Player = ContentDatabase["players"][number];
/** Somebody the last preseason changed. */
interface Changed {
	readonly player: Player;
	readonly development: NonNullable<Player["development"]>;
	/** Of his level. */
	readonly gain: number;
	/** Whether he is better or worse: by his level or, if it stays, his figures. */
	readonly trend: number;
}

/** The user's players that changed, whoever gained most first. */
const changedIn = (players: readonly Player[], team: string): Changed[] =>
	players
		.flatMap((player) => {
			const { development, level } = player;
			if (player.team !== team || !development?.last) return [];
			const { levelBefore, before } = development.last;
			const gain = level - levelBefore;
			const points = gained(player, PLAYER_ATTRIBUTES, before);
			return [{ player, development, gain, trend: gain || points }];
		})
		.sort(
			(a, b) =>
				b.gain - a.gain || b.trend - a.trend || b.player.level - a.player.level,
		);

/** Points of `keys` together since the season before. */
const gained = (
	{ attributes }: Player,
	keys: readonly PlayerAttribute[],
	before: Partial<Record<PlayerAttribute, number>>,
) =>
	keys.reduce(
		(sum, key) => sum + attributes[key] - (before[key] ?? attributes[key]),
		0,
	);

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
	const better = squad.filter(({ trend }) => trend > 0).length;
	const worse = squad.filter(({ trend }) => trend < 0).length;
	return {
		alerts: [
			{
				key: "development",
				picture: <ChartNoAxesColumn className="size-7 text-action" />,
				text: t("development.title"),
				detail: [
					better && t("development.better", { count: better }),
					worse && t("development.worse", { count: worse }),
				]
					.filter(Boolean)
					.join(", "),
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
									<th scope="col" className="w-[150px] font-semibold">
										{t("market.column.rating")}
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
}: Omit<Changed, "trend"> & { openPlayer: OpenPlayerCard }) {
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
					<Group
						player={player}
						development={development}
						group={group}
						changes={changes}
					/>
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
			<span role="img" aria-label={label} data-row-tooltip>
				<Points up={gain > 0}>{Math.abs(gain)}</Points>
			</span>
		</Tooltip>
	);
}

/** The mean of a group of age and the points it moved, with why on hover. */
function Group({
	player,
	development,
	group,
	changes,
}: {
	player: Player;
	development: Changed["development"];
	group: keyof typeof AGE_GROUPS;
	changes: ReturnType<typeof changesOf>;
}) {
	const { t, i18n } = useTranslation();
	const groupName = useAgeGroupName();
	const words = useChangeWords();
	const keys: readonly PlayerAttribute[] = AGE_GROUPS[group];
	const { attributes } = player;
	const mean = Math.round(
		keys.reduce((sum, key) => sum + attributes[key], 0) / keys.length,
	);
	const moved = keys.flatMap((key) => {
		const change = changes.get(key);
		const name = t(`draft.board.attr.${key}`);
		return change ? [{ key, name, value: attributes[key], ...change }] : [];
	});
	const [first] = moved;
	const figure =
		"block font-bold font-display text-[26px] tabular-nums leading-none";
	if (!first) return <span className={cn(figure, "text-muted")}>{mean}</span>;
	const { up } = first;
	const points = pointsIn(i18n.language)(
		(gained(player, keys, development.last?.before ?? {}) / keys.length) * 100,
	);
	const causes = sharedCauses(moved);
	const name = groupName(group);
	return (
		<Tooltip
			heading={name}
			extra={
				<span aria-hidden="true" className="grid gap-2 pt-1">
					<span className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-1.5 gap-y-1 text-[14px] leading-tight">
						{moved.map((one) => (
							<Fragment key={one.key}>
								<span className="pr-4">{one.name}</span>
								<span className="text-muted tabular-nums">{one.before}</span>
								<ArrowRight size={13} className="text-muted" />
								<b className={cn("tabular-nums", changeColor(up))}>
									{one.value}
								</b>
							</Fragment>
						))}
					</span>
					<span className="border-line border-t pt-2">
						<Causes causes={causes} />
					</span>
				</span>
			}
		>
			<span
				role="img"
				aria-label={t(up ? "development.groupUp" : "development.groupDown", {
					name,
					value: mean,
					points,
				})}
				aria-description={sentences([
					...moved.flatMap((one) => [
						words.title(one.name, one.value, up),
						t("development.before", { level: one.before }),
					]),
					words.causes({ causes }),
				])}
				data-row-tooltip
				className="flex w-fit items-end gap-1.5"
			>
				<span className={figure}>{mean}</span>
				<Points up={up}>{points}</Points>
			</span>
		</Tooltip>
	);
}

/** How much something moved, beside its figure. */
const Points = ({ up, children }: { up: boolean; children: ReactNode }) => (
	<span
		className={cn(
			"flex items-center font-bold text-[18px] tabular-nums leading-none",
			changeColor(up),
		)}
	>
		<ChangeArrow up={up} size={18} />
		{children}
	</span>
);
