import type { Side } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { StatIcon } from "../assets/stat-icon";
import type { TeamNames } from "./scoreboard";

/**
 * The player column's tracks, shared by its header and every row: photo,
 * the visible part of the champion badge, the two summoner spells (#374),
 * then the name. The portraits and spells keep fixed tracks so every name
 * shares its centre with the player header.
 */
export const playerTracks = {
	blue: "grid grid-cols-[calc(var(--photo)*0.8)_calc(var(--photo)*0.32)_var(--spell-track)_minmax(0,1fr)] items-center",
	red: "grid grid-cols-[minmax(0,1fr)_var(--spell-track)_calc(var(--photo)*0.32)_calc(var(--photo)*0.8)] items-center",
} as const;
/** The player name and header share the same track and centre. */
export const nameAlign = {
	blue: "col-start-4 ml-1 min-w-0 text-center",
	red: "col-start-1 row-start-1 mr-1 min-w-0 text-center",
} as const;

/** «Player» header, aligned like the names below it (#548). */
function PlayerHeader({ side }: { side: Side }) {
	const { t } = useTranslation();
	return (
		<th scope="col" className="px-1!">
			<span className={playerTracks[side]}>
				<span className={`truncate ${nameAlign[side]}`}>
					{t("draft.match.faceToFace.player")}
				</span>
			</span>
		</th>
	);
}

const columns = ["kda", "cs", "gold"] as const;
export const statCellAlign = "px-1.5 tabular-nums text-center";
function StatHeader({ column }: { column: (typeof columns)[number] }) {
	const { t } = useTranslation();
	return (
		// Icon centred over its label with a 4 px gap (#509, #589).
		<th scope="col" className={`py-1! ${statCellAlign}`}>
			<span className="inline-flex flex-col items-center gap-1">
				<StatIcon stat={column} size={18} />
				{t(`draft.match.faceToFace.${column}`)}
			</span>
		</th>
	);
}

export function FaceToFaceHeaders({ names }: { names: TeamNames }) {
	const { t } = useTranslation();
	return (
		<thead>
			<tr>
				<th scope="colgroup" data-side="blue" colSpan={4} className="py-0.5!">
					{names.blue}
				</th>
				<td />
				<th scope="colgroup" data-side="red" colSpan={4} className="py-0.5!">
					{names.red}
				</th>
			</tr>
			<tr className="text-[12px]">
				<PlayerHeader side="blue" />
				{columns.map((column) => (
					<StatHeader key={column} column={column} />
				))}
				<th scope="col">{t("draft.match.lane")}</th>
				{[...columns].reverse().map((column) => (
					<StatHeader key={column} column={column} />
				))}
				<PlayerHeader side="red" />
			</tr>
		</thead>
	);
}
