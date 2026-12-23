import type { PositionMastery, Role } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { createContext, useContext, useId } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { LevelBar } from "../draft/board/player-card";
import { wantedPosition } from "../filters";
import { levelColor, levelFill, levelOf } from "../level-scale";
import type { DatabasePlayer } from "./database-filters";

/**
 * «Positions» on the player card (plan 50, U1): the main one first, each with
 * its mastery out of 100 and, in the tooltip, what playing there costs. Every
 * player shows the exact value until scouting gives ranges (plan 19, #1641).
 */
export function PlayerPositions({
	positions,
}: {
	positions: readonly PositionMastery[];
}) {
	const { t } = useTranslation();
	const headingId = useId();
	const main = positions[0];
	if (!main) return null;
	return (
		<section
			aria-labelledby={headingId}
			className="mt-[clamp(8px,1.6vh,18px)] flex flex-wrap items-center gap-x-[clamp(14px,1.6vw,28px)] gap-y-1 text-[clamp(14px,2.2vh,19px)]"
		>
			<h3
				id={headingId}
				className="font-bold text-action uppercase tracking-wide"
			>
				{t("player.positions.title")}
			</h3>
			<ul className="flex flex-wrap gap-x-[clamp(14px,1.6vw,28px)] gap-y-1">
				{positions.map(({ role, mastery }) => {
					const position = t(`market.role.${role}`);
					const isMain = role === main.role;
					const level = levelOf(mastery);
					return (
						<li
							key={role}
							aria-label={t(
								isMain ? "player.positions.main" : "player.positions.mastery",
								{ position, value: mastery },
							)}
							className="min-w-[clamp(96px,9vw,150px)]"
						>
							<Tooltip
								focusable
								heading={t("player.positions.heading", {
									position,
									value: mastery,
								})}
								content={
									isMain
										? t("player.positions.mainHelp")
										: t("player.positions.help", {
												position,
												main: t(`market.role.${main.role}`),
											})
								}
							>
								<span className="block">
									<span className="flex items-center gap-2">
										<GameRoleIcon role={role} size={20} />
										<span>{position}</span>
										<span
											className={`ms-auto font-semibold tabular-nums ${levelColor[level]}`}
										>
											{mastery}
										</span>
									</span>
									<LevelBar
										slot="mastery-bar"
										value={mastery}
										fill={levelFill[level]}
										className="mt-0.5 h-[clamp(3px,0.5vh,5px)]"
									/>
								</span>
							</Tooltip>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

const NO_ROLES: readonly Role[] = [];
const Wanted = createContext(NO_ROLES);

/**
 * The roles a list also looks for among the secondary positions. A context,
 * so the columns keep their identity when the filter changes.
 */
export const WantedRoles = Wanted.Provider;

/** Why a player of another role is in the list (plan 50, U3). */
export function SecondaryRoleNote({
	player,
}: {
	player: Pick<DatabasePlayer, "role" | "positions">;
}) {
	const { t } = useTranslation();
	const wanted = useContext(Wanted);
	if (wanted.length === 0 || wanted.includes(player.role)) return null;
	const known = wantedPosition(player, new Set(wanted));
	if (!known) return null;
	const { role, mastery } = known;
	const values = { position: t(`market.role.${role}`), value: mastery };
	return (
		<Tooltip content={t("market.secondaryRole.hint", values)}>
			<span className="ms-2 inline-flex items-center gap-1 rounded-control border border-line px-1 align-middle text-[13px] tabular-nums">
				<GameRoleIcon role={role} size={16} />
				<span aria-hidden="true">{mastery}</span>
				<span className="sr-only">{t("market.secondaryRole", values)}</span>
			</span>
		</Tooltip>
	);
}
