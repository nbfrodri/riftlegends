import type { Role } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import type { CardKind, CardPerson } from "../../database/card/person-photo";
import type { DatabasePlayer } from "../../database/database-filters";
import { PersonCut } from "../../market/person-cut";

// The faces of a stop of the market: who each one is, at a glance.

const PHOTO = "h-[clamp(62px,9.6vh,84px)] w-full";
const TILE =
	"grid w-full min-w-0 grid-cols-[minmax(0,1fr)] bg-surface text-center leading-none";

/** The position and the name under a face, and a figure if there is one. */
function Caption({
	icon,
	name,
	figure,
}: {
	icon: ReactNode;
	name: string;
	figure?: ReactNode;
}) {
	return (
		<span className="grid grid-cols-[minmax(0,1fr)] justify-items-center gap-1.5 px-1.5 py-2">
			<span className="flex max-w-full items-center gap-1 font-semibold text-[13px]">
				{icon}
				<span className="truncate leading-tight">{name}</span>
			</span>
			{figure && (
				<span className="text-[13px] text-muted tabular-nums">{figure}</span>
			)}
		</span>
	);
}

export interface FaceDetail {
	readonly person: CardPerson;
	readonly kind: CardKind;
	/** What they play or do, as an icon and in words. */
	readonly icon: ReactNode;
	readonly post: string;
	/** Under the name: a salary or a level. */
	readonly figure: string;
	/** What the figure is, in the tooltip and read out. */
	readonly detail: string;
}

export type OpenFace = (
	face: Pick<FaceDetail, "person" | "kind">,
	trigger: HTMLElement,
) => void;

/** Rows of faces that open their cards. */
export function Faces({
	label,
	faces,
	onOpen,
}: {
	label: string;
	faces: readonly FaceDetail[];
	onOpen: OpenFace;
}) {
	return (
		<ul
			aria-label={label}
			className="grid grid-cols-[repeat(10,minmax(0,1fr))] gap-1.5"
		>
			{faces.map((face) => {
				const { person, kind, icon, post, figure, detail } = face;
				const about = `${post}. ${detail}`;
				return (
					<li key={person.id} className="flex">
						<Tooltip heading={person.handle} content={about}>
							<button
								type="button"
								aria-label={`${person.handle}. ${about}`}
								onClick={({ currentTarget }) => onOpen(face, currentTarget)}
								className={`${TILE} press cursor-pointer hover:bg-line`}
							>
								<PersonCut person={person} kind={kind} className={PHOTO} />
								<Caption icon={icon} name={person.handle} figure={figure} />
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
				<Caption
					icon={<GameRoleIcon role={role} size={16} />}
					name={player.handle}
				/>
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
