import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { competitionName } from "../../competition/names";
import { NamedCrest, TeamCrest } from "../../draft/team-crest";
import { Face } from "../club/club-people";
import { EventLogo } from "./event-logo";
import type { Edition, PastPerson } from "./history-view";
import { Versus } from "./versus";

export interface ChampionRow {
	readonly competition: string;
	/** The titles given so far, in order. */
	readonly editions: readonly Edition[];
	/** Then the last one is the champion of the year. */
	readonly finished: boolean;
	/** The best player of the champion, if known. */
	readonly best?: PastPerson | null | undefined;
	/** The day it starts, of one that has not. */
	readonly starts?: string | undefined;
}

/** The champions of the other competitions of the year; each one opens. */
export function ChampionRows({
	rows,
	own,
	onOpen,
}: {
	rows: readonly ChampionRow[];
	/** The club of the user. */
	own: string | null;
	onOpen: (competition: string) => void;
}) {
	return (
		<ul className="grid min-h-0 auto-rows-fr gap-2">
			{rows.map((row) => {
				const open = () => onOpen(row.competition);
				return (
					<li key={row.competition} className="min-h-0">
						{row.finished ? (
							<Finished row={row} own={own} onOpen={open} />
						) : (
							<InPlay row={row} onOpen={open} />
						)}
					</li>
				);
			})}
		</ul>
	);
}

const card =
	"grid size-full items-center overflow-hidden border border-transparent bg-panel text-left";
const opens =
	"press hover:border-action hover:bg-surface focus-visible:border-action focus-visible:bg-surface";

function Finished({
	row: { competition, editions, best },
	own,
	onOpen,
}: {
	row: ChampionRow;
	own: string | null;
	onOpen: () => void;
}) {
	const { t } = useTranslation();
	const last = editions.at(-1);
	if (!last) return null;
	const { champion, split } = last;
	const { length } = champion.name;
	return (
		<button
			type="button"
			onClick={onOpen}
			className={cn(
				card,
				opens,
				"cursor-pointer",
				"grid-cols-[70px_62px_minmax(0,1fr)_auto_64px]",
			)}
		>
			<Badge competition={competition} />
			<span className="grid justify-items-center gap-1">
				<TeamCrest
					id={champion.id}
					name={champion.name}
					className={split ? "h-8 w-9" : "size-9"}
				/>
				{split && <SplitName>{split.short}</SplitName>}
			</span>
			<span className="min-w-0">
				<b
					className={cn(
						length > 11 ? "text-[13px]" : "text-[15px]",
						length > 24
							? "line-clamp-3 leading-[1.05]"
							: "line-clamp-2 leading-[1.15]",
						champion.id === own && "text-action",
					)}
				>
					{champion.name}
				</b>
				<span className="mt-0.5 flex items-center gap-2 text-[14px] text-muted leading-none">
					<Versus edition={last} crest={length > 24 ? "h-4 w-5" : "h-5 w-6"} />
				</span>
			</span>
			<span className="flex gap-2 pr-2.5 pl-1.5">
				{editions.slice(0, -1).map((edition) => (
					<span
						key={edition.split?.name}
						className="grid justify-items-center gap-1"
					>
						<NamedCrest
							id={edition.champion.id}
							name={t("history.splitChampion", {
								team: edition.champion.name,
								split: edition.split?.name,
							})}
							className="h-[22px] w-6 opacity-85"
						/>
						<SplitName>{edition.split?.short}</SplitName>
					</span>
				))}
			</span>
			{best && (
				<span
					aria-hidden="true"
					className="h-full w-16 overflow-hidden bg-surface"
				>
					<Face person={best} club={champion} className="size-full" />
				</span>
			)}
		</button>
	);
}

/** Not finished: the splits it has given, or when it starts. */
function InPlay({
	row: { competition, editions, starts },
	onOpen,
}: {
	row: ChampionRow;
	onOpen: () => void;
}) {
	const { t } = useTranslation();
	const layout = "grid-cols-[70px_minmax(0,1fr)]";
	const content = (
		<>
			<Badge competition={competition} dim />
			<span className="flex items-center justify-between gap-3 px-4">
				<span className="text-[14px] text-muted">
					{starts ? t("history.starts", { date: starts }) : t("history.inPlay")}
				</span>
				{editions.map(({ champion, split }) => (
					<span
						key={split?.name}
						className="flex min-w-0 items-center gap-2.5 text-right"
					>
						<span className="min-w-0">
							<b className="block truncate text-[14px] leading-tight">
								{champion.name}
							</b>
							<span className="block text-[13px] text-muted leading-tight">
								{split?.name}
							</span>
						</span>
						<TeamCrest
							id={champion.id}
							name={champion.name}
							className="h-8 w-9 shrink-0"
						/>
					</span>
				))}
			</span>
		</>
	);
	return editions.length > 0 ? (
		<button
			type="button"
			onClick={onOpen}
			className={cn(card, opens, layout, "cursor-pointer")}
		>
			{content}
		</button>
	) : (
		<div className={cn(card, layout)}>{content}</div>
	);
}

const SplitName = ({ children }: { children: string | undefined }) => (
	<span className="text-[13px] text-muted leading-none">{children}</span>
);

function Badge({ competition, dim }: { competition: string; dim?: boolean }) {
	const { t } = useTranslation();
	return (
		<span
			className={cn(
				"grid h-full place-content-center justify-items-center gap-1 bg-surface",
				dim && "opacity-70",
			)}
		>
			<span className="whitespace-nowrap text-[13px] text-muted leading-none">
				{competitionName(t, competition)}
			</span>
			<span aria-hidden="true" className="order-first">
				<EventLogo competition={competition} className="size-8" />
			</span>
		</span>
	);
}
