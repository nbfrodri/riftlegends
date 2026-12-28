import type { Role } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import type { DatabasePlayer } from "../../database/database-filters";
import { PersonCut } from "../../market/person-cut";

// The faces of a stop of the market: who each one is, at a glance.

const PHOTO = "h-[clamp(64px,11.5vh,92px)] w-full";
const TILE = "grid w-full min-w-0 bg-surface text-center leading-none";

/** The position and the name under a face, and a figure if there is one. */
function Caption({
	role,
	name,
	figure,
}: {
	role: Role;
	name: string;
	figure?: ReactNode;
}) {
	return (
		<span className="grid justify-items-center gap-1.5 px-1.5 py-2">
			<span className="flex max-w-full items-center gap-1 font-semibold text-[14px]">
				<GameRoleIcon role={role} size={16} />
				<span className="truncate leading-tight">{name}</span>
			</span>
			{figure && (
				<span className="text-[13px] text-muted tabular-nums">{figure}</span>
			)}
		</span>
	);
}

export interface FaceDetail {
	readonly player: DatabasePlayer;
	/** Under the name: a salary or a level. */
	readonly figure: string;
	/** What the figure is, in the tooltip and read out. */
	readonly detail: string;
}

/** A row of faces that open their cards. */
export function Faces({
	label,
	faces,
	onOpen,
}: {
	label: string;
	faces: readonly FaceDetail[];
	onOpen: (player: string, trigger: HTMLElement) => void;
}) {
	const { t } = useTranslation();
	return (
		<ul
			aria-label={label}
			className="grid grid-cols-[repeat(8,minmax(0,1fr))] gap-1.5"
		>
			{faces.map(({ player, figure, detail }) => {
				const about = `${t(`market.role.${player.role}`)}. ${detail}`;
				return (
					<li key={player.id} className="flex">
						<Tooltip heading={player.handle} content={about}>
							<button
								type="button"
								aria-label={`${player.handle}. ${about}`}
								onClick={({ currentTarget }) =>
									onOpen(player.id, currentTarget)
								}
								className={`${TILE} press cursor-pointer hover:bg-line`}
							>
								<PersonCut person={player} className={PHOTO} />
								<Caption
									role={player.role}
									name={player.handle}
									figure={figure}
								/>
							</button>
						</Tooltip>
					</li>
				);
			})}
		</ul>
	);
}

/** Whoever plays a position, or the hole nobody fills. */
export function Starter({
	role,
	player,
}: {
	role: Role;
	player: DatabasePlayer | undefined;
}) {
	const { t } = useTranslation();
	if (player)
		return (
			<li className={TILE}>
				<PersonCut person={player} className={PHOTO} />
				<Caption role={role} name={player.handle} />
			</li>
		);
	return (
		<li
			className={`${TILE} bg-transparent text-bad outline-2 outline-bad -outline-offset-2 outline-dashed`}
		>
			<span
				aria-hidden="true"
				className={`${PHOTO} grid place-items-center opacity-80`}
			>
				<span className="scale-[1.8]">
					<GameRoleIcon role={role} size={24} />
				</span>
			</span>
			<span className="grid gap-1.5 px-1.5 py-2 font-semibold text-[14px]">
				<span className="sr-only">{t(`market.role.${role}`)}</span>
				<span className="leading-tight">{t("career.market.gap")}</span>
			</span>
		</li>
	);
}
