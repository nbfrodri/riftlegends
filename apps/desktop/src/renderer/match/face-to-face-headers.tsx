import type { Side } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { StatIcon } from "../assets/stat-icon";
import type { TeamNames } from "./scoreboard";

/**
 * The player column's tracks, shared by its header and every row: photo,
 * the two summoner spells (#374),
 * then the name. The portraits and spells keep fixed tracks so every name
 * shares its centre with the player header.
 */
export const playerTracks = {
	blue: "grid grid-cols-[var(--photo)_var(--spell-track)_minmax(0,1fr)] items-center",
	red: "grid grid-cols-[minmax(0,1fr)_var(--spell-track)_var(--photo)] items-center",
} as const;
/** The player name and header share the same track and centre. */
export const nameAlign = {
	blue: "col-start-3 row-start-1 min-w-0 text-center",
	red: "col-start-1 row-start-1 min-w-0 text-center",
} as const;

/**
 * Every column header sits at the bottom of its row with the same padding,
 * so the labels share one baseline under the stat icons (#1370 review).
 * Important: the panel table centres every cell.
 */
const headerCell = "py-1! align-bottom!";

/** «Player» header, aligned like the names below it (#548). */
function PlayerHeader({ side }: { side: Side }) {
	const { t } = useTranslation();
	return (
		<th scope="col" className={`px-0! ${headerCell}`}>
			<span className={playerTracks[side]}>
				<span className={`truncate ${nameAlign[side]}`}>
					{t("draft.match.faceToFace.player")}
				</span>
			</span>
		</th>
	);
}

const columns = ["kda", "cs", "gold"] as const;
export const statCellAlign = "px-0.5 tabular-nums text-center";
function StatHeader({ column }: { column: (typeof columns)[number] }) {
	const { t } = useTranslation();
	return (
		// Icon centred over its label with a 4 px gap (#509, #589).
		<th scope="col" className={`${headerCell} ${statCellAlign}`}>
			<span className="inline-flex flex-col items-center gap-1">
				<StatIcon stat={column} size={18} />
				{t(`draft.match.faceToFace.${column}`)}
			</span>
		</th>
	);
}

/** «Lv» beside K/D/A (#1202): short on screen, the full name in the tooltip and for screen readers. */
function LevelHeader() {
	const { t } = useTranslation();
	const name = t("draft.match.faceToFace.levelName");
	return (
		<th
			scope="col"
			aria-label={name}
			className={`${headerCell} px-0! ${statCellAlign}`}
		>
			<Tooltip content={name}>
				<span aria-hidden="true">{t("draft.match.faceToFace.level")}</span>
			</Tooltip>
		</th>
	);
}

export function FaceToFaceHeaders({
	names,
	showLevel,
}: {
	names: TeamNames;
	/** Some player has a level; older logs have none (#1202). */
	showLevel: boolean;
}) {
	const { t } = useTranslation();
	const span = showLevel ? 5 : 4;
	return (
		<thead>
			<tr>
				<th
					scope="colgroup"
					data-side="blue"
					colSpan={span}
					className="py-0.5!"
				>
					{names.blue}
				</th>
				<td />
				<th scope="colgroup" data-side="red" colSpan={span} className="py-0.5!">
					{names.red}
				</th>
			</tr>
			<tr className="text-[12px]">
				<PlayerHeader side="blue" />
				{showLevel && <LevelHeader />}
				{columns.map((column) => (
					<StatHeader key={column} column={column} />
				))}
				<th scope="col" className={headerCell}>
					{t("draft.match.lane")}
				</th>
				{[...columns].reverse().map((column) => (
					<StatHeader key={column} column={column} />
				))}
				{showLevel && <LevelHeader />}
				<PlayerHeader side="red" />
			</tr>
		</thead>
	);
}
