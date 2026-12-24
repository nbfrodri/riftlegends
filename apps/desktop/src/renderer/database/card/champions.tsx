import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { LevelBar } from "../../draft/board/player-card";
import { ChampionPortrait } from "../../draft/champion-portrait";
import { levelColor, levelFill, levelOf } from "../../level-scale";
import type { DatabasePlayer } from "../database-filters";

// The champions of a player as pictures (#2002): the better he plays one, the
// more room it takes.

const KINDS = ["main", "secondary", "weak"] as const;
const WIDTH = { main: "2.1fr", secondary: "1.25fr", weak: "0.8fr" };
/** Beside those of another player only the good ones fit. */
const FEW = 4;

interface ChampionsProps {
	player: DatabasePlayer;
	names: ReadonlyMap<string, string>;
	/** Small and without the weak ones. */
	few?: boolean;
}
type Entry = DatabasePlayer["pool"][number];

export function Champions({ player, names, few = false }: ChampionsProps) {
	const { t } = useTranslation();
	const pool = KINDS.flatMap((kind) =>
		player.pool.filter((entry) => entry.kind === kind),
	);
	const shown = few
		? pool.filter(({ kind }) => kind !== "weak").slice(0, FEW)
		: pool;
	if (shown.length === 0) return null;
	return (
		<ul
			aria-label={t("draft.board.pool.title")}
			className={few ? "flex gap-1" : "grid h-[154px] shrink-0 gap-1.5"}
			style={
				few
					? undefined
					: {
							gridTemplateColumns: shown
								.map(({ kind }) => WIDTH[kind])
								.join(" "),
						}
			}
		>
			{shown.map((entry) => (
				<Champion
					key={entry.champion}
					entry={entry}
					name={names.get(entry.champion) ?? entry.champion}
					few={few}
				/>
			))}
		</ul>
	);
}

function Champion({
	entry: { champion, mastery, kind },
	name,
	few,
}: {
	entry: Entry;
	name: string;
	few: boolean;
}) {
	const { t } = useTranslation();
	const level = levelOf(mastery);
	const label = t("draft.board.pool.mastery", {
		champion: name,
		value: mastery,
	});
	return (
		<Tooltip focusable heading={label} content={t(`draft.board.pool.${kind}`)}>
			<li
				aria-label={label}
				className={cn("flex min-w-0 flex-col", few && "w-[38px]")}
			>
				<span
					className={cn(
						"grid overflow-hidden",
						!few && "min-h-0 flex-1",
						kind === "weak" && "opacity-60 grayscale",
					)}
				>
					<ChampionPortrait id={champion} size={few ? "chip" : "tile"} />
				</span>
				<span
					className={
						few ? "pt-0.5" : "flex h-[26px] items-center gap-2 bg-surface px-2"
					}
				>
					<LevelBar
						slot="mastery-bar"
						value={mastery}
						fill={levelFill[level]}
						className={few ? "h-1" : "h-1.5 flex-1"}
					/>
					{!few && kind === "main" && (
						<span
							className={cn(
								"font-bold text-[15px] tabular-nums leading-none",
								levelColor[level],
							)}
						>
							{mastery}
						</span>
					)}
				</span>
			</li>
		</Tooltip>
	);
}
