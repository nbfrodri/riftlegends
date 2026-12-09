// biome-ignore-all lint/a11y/useSemanticElements: the grid layout needs divs; the table roles are explicit.
// biome-ignore-all lint/a11y/useFocusableInteractive: rows and cells are not interactive; the buttons inside are.
import { ROLES, type SeriesOptions } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { levelColor, levelOf } from "../../level-scale";
import { ChampionPortrait } from "../champion-portrait";
import { PortraitFrame } from "../portrait-frame";
import { TeamCrest } from "../team-crest";
import type { PoolChampion } from "./champion-pool";

type Player = SeriesOptions["teams"][number]["players"][number];

/** What the tab reads of each team: `SeriesOptions["teams"]` fits. */
export interface PoolsTeam {
	id: string;
	name: string;
	players: readonly Pick<Player, "id" | "handle" | "role" | "pool">[];
}

const KINDS = ["main", "secondary"] as const;

/**
 * One champion of a player's pool: the pool tile's portrait, frame and
 * unavailable state (#417) at icon size, with its mastery. A click selects it
 * as in the pool; right click or I opens the shared card.
 */
const PoolEntry = memo(function PoolEntry(props: {
	id: string;
	name: string;
	mastery: number;
	unavailable: PoolChampion["unavailable"];
	selected: boolean;
	onSelect: (id: string) => void;
}) {
	const { t } = useTranslation();
	const { id, name, unavailable } = props;
	const reason = unavailable ? t(`draft.board.status.${unavailable}`) : null;
	const label = t("draft.board.pool.mastery", {
		champion: name,
		value: props.mastery,
	});
	return (
		<Tooltip heading={reason ? name : undefined} content={reason ?? name}>
			<button
				type="button"
				data-silent-click
				data-card-champion={id}
				aria-keyshortcuts="I"
				aria-pressed={props.selected}
				aria-disabled={unavailable ? true : undefined}
				aria-label={reason ? `${label}. ${reason}` : label}
				onClick={() => !unavailable && props.onSelect(id)}
				className={`press group relative flex size-[clamp(40px,5.4vh,64px)] shrink-0 [&_[role=img]]:text-[clamp(14px,2.3vh,22px)] overflow-hidden rounded-[4px] outline-offset-2 focus-visible:outline-2 focus-visible:outline-action ${unavailable ? "cursor-default" : "cursor-pointer"}`}
			>
				<ChampionPortrait
					id={id}
					size="tile"
					unavailable={unavailable !== null}
				/>
				<PortraitFrame glow={!unavailable} />
				<span
					data-slot="mastery-value"
					aria-hidden
					className={`pointer-events-none absolute right-0 bottom-0 rounded-tl-[3px] bg-panel/90 px-[3px] font-bold text-[10px] tabular-nums leading-[13px] ${unavailable ? "text-muted" : levelColor[levelOf(props.mastery)]}`}
				>
					{props.mastery}
				</span>
				{props.selected && (
					<span
						data-slot="selection"
						aria-hidden
						className="pointer-events-none absolute inset-0 rounded-[4px] bg-action/20 ring-2 ring-action ring-inset"
					/>
				)}
			</button>
		</Tooltip>
	);
});

/**
 * The pools tab (#868): the ten starters, blue team first and top to support,
 * with their mains and secondary champions. What is banned, picked or locked
 * by fearless looks as in the pool and follows each turn. Plan 20 will show a
 * career rival's pool only as far as scouting has found it.
 */
export const PlayerPools = memo(function PlayerPools(props: {
	teams: readonly PoolsTeam[];
	champions: readonly PoolChampion[];
	selected: string | null;
	onSelect: (id: string) => void;
}) {
	const { t } = useTranslation();
	const byId = useMemo(
		() => new Map(props.champions.map((c) => [c.id, c])),
		[props.champions],
	);
	const head = "font-bold text-[11px] text-muted uppercase";
	return (
		<div className="mb-[9px] min-h-0 flex-1 scroll-edge-[15px]">
			<div className="grid h-full min-h-fit grid-cols-2 gap-x-4">
				{props.teams.map((team, index) => (
					<div
						key={team.id}
						role="table"
						aria-label={team.name}
						className="flex min-w-0 flex-col border border-line bg-surface/25 p-1"
					>
						<div className="flex items-center gap-2 pb-0.5">
							<TeamCrest
								id={team.id}
								name={team.name}
								className="size-5 shrink-0"
							/>
							<span aria-hidden className="truncate font-bold text-[14px]">
								{team.name}
							</span>
							<span
								aria-hidden
								className={`ml-auto shrink-0 font-bold text-[11px] uppercase ${index === 0 ? "text-side-blue" : "text-side-red"}`}
							>
								{t(index === 0 ? "draft.side.blue" : "draft.side.red")}
							</span>
						</div>
						<div role="rowgroup" className="contents">
							<div role="row" className="grid grid-cols-2 gap-x-2 px-2 pb-0.5">
								<span role="columnheader" className="sr-only">
									{t("draft.board.pools.player")}
								</span>
								{KINDS.map((kind) => (
									<span key={kind} role="columnheader" className={head}>
										{t(`draft.board.pool.${kind}`)}
									</span>
								))}
							</div>
						</div>
						<div role="rowgroup" className="flex min-h-0 flex-1 flex-col gap-1">
							{[...team.players]
								.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))
								.map((player) => (
									<div
										key={player.id}
										role="row"
										className="grid flex-1 grid-cols-2 grid-rows-[auto_1fr] content-center gap-x-2 border border-line bg-surface/50 px-2 py-px"
									>
										<div
											role="rowheader"
											className="col-span-2 min-w-0 text-left"
										>
											<span className="sr-only">
												{t("draft.board.player", {
													handle: player.handle,
													team: team.name,
													role: t(`market.role.${player.role}`),
												})}
											</span>
											<span
												aria-hidden
												className="flex min-w-0 items-center gap-1.5"
											>
												<GameRoleIcon role={player.role} size={18} />
												<span className="truncate font-semibold text-[13px] text-text leading-none">
													{player.handle}
												</span>
											</span>
										</div>
										{KINDS.map((kind) => (
											<div
												key={kind}
												role="cell"
												className="flex flex-wrap content-center gap-1"
											>
												{player.pool.map(({ champion, kind: of, mastery }) => {
													const known = byId.get(champion);
													// Only champions this draft offers.
													return (
														of === kind &&
														known && (
															<PoolEntry
																key={champion}
																id={champion}
																name={known.name}
																mastery={mastery}
																unavailable={known.unavailable}
																selected={champion === props.selected}
																onSelect={props.onSelect}
															/>
														)
													);
												})}
											</div>
										))}
									</div>
								))}
						</div>
					</div>
				))}
			</div>
		</div>
	);
});
