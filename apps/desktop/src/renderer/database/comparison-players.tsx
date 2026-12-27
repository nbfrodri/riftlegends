import { ROLES } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import type { CardItem } from "./card/card-groups";
import { PersonCrest, PersonPhoto } from "./card/person-photo";
import { type Column, colors } from "./comparison-groups";
import type { DatabasePlayer } from "./database-filters";

export function FirstPlayer({
	players,
	onPick,
}: {
	players: readonly DatabasePlayer[];
	onPick: (id: string) => void;
}) {
	const { t } = useTranslation();
	const ranked = [...players].sort((a, b) => b.level - a.level);
	return (
		<div className="grid min-h-0 flex-1 grid-cols-5 gap-3">
			{ROLES.map((role) => (
				<fieldset key={role} className="flex min-h-0 min-w-0 flex-col gap-2">
					<legend className="mx-auto pb-2">
						<span className="flex items-center gap-2 font-bold">
							<GameRoleIcon role={role} size={20} />
							{t(`market.role.${role}`)}
						</span>
					</legend>
					{ranked
						.filter((p) => p.role === role)
						.slice(0, 5)
						.map((player) => (
							<Tooltip
								key={player.id}
								content={player.teamName || t("status.freeAgent")}
							>
								<Button
									variant="ghost"
									aria-label={player.handle}
									onClick={() => onPick(player.id)}
									className="min-h-0 flex-1 justify-start overflow-hidden bg-panel p-0 pr-2"
								>
									<PersonPhoto
										person={player}
										kind="player"
										className="h-full w-[34%] shrink-0"
									/>
									<span className="flex min-w-0 flex-col items-start gap-1">
										<strong className="max-w-full truncate">
											{player.handle}
										</strong>
										<span className="flex items-center gap-2 text-sm text-muted">
											{player.team && (
												<PersonCrest person={player} className="size-5" />
											)}
											{player.level}
										</span>
									</span>
								</Button>
							</Tooltip>
						))}
				</fieldset>
			))}
		</div>
	);
}

export function PlayerHead({
	column: { player, line, missing },
	league,
	index,
	remove,
}: {
	column: Column;
	league: string | undefined;
	index: number;
	remove: (id: string) => void;
}) {
	const { t } = useTranslation();
	const button = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => {
		if (index === 3) button.current?.focus();
	}, [index]);
	const label = t("compare.remove", { handle: player.handle });
	return (
		<th scope="col" className="relative py-2">
			<PersonPhoto person={player} kind="player" className="mx-auto size-16" />
			<Tooltip content={label}>
				<Button
					variant="ghost"
					ref={button}
					aria-label={label}
					onClick={() => remove(player.id)}
					className="absolute top-0 right-0"
				>
					<X aria-hidden="true" size={15} />
				</Button>
			</Tooltip>
			<Tooltip
				focusable
				heading={player.handle}
				content={missing ?? (player.teamName || t("status.freeAgent"))}
			>
				<span
					className="flex items-center justify-center gap-1"
					style={{ color: colors[index] }}
				>
					{player.team && (
						<PersonCrest person={player} className="size-5 shrink-0" />
					)}
					<span className="truncate">{player.handle}</span>
				</span>
			</Tooltip>
			{line && (
				<span className="flex justify-center gap-2 text-muted text-xs">
					<span>{league}</span>
					<span>
						{line.games} {t("card.games", { count: line.games })}
					</span>
				</span>
			)}
			{missing && (
				<span className="block text-xs text-muted">
					—<span className="sr-only">{missing}</span>
				</span>
			)}
		</th>
	);
}

export function ComparisonDetail({
	active,
	selected,
}: {
	active: CardItem | undefined;
	selected: DatabasePlayer[];
}) {
	return (
		<div className="h-24 text-center text-[14px]" aria-hidden="true">
			{active && (
				<>
					<strong>{active.full}</strong>
					<div className="mt-1 flex justify-evenly gap-1 font-bold tabular-nums">
						{active.series?.map((cell, index) => {
							const player = selected[index];
							return (
								player && (
									<span
										key={cell.color}
										className="flex min-w-0 flex-col items-center"
										style={{ color: cell.color }}
									>
										<PersonCrest person={player} className="size-5" />
										<span className="max-w-full truncate">{player.handle}</span>
										{cell.figure}
									</span>
								)
							);
						})}
					</div>
				</>
			)}
		</div>
	);
}
