import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { countsOf } from "../../competition/honour-counts";
import { Face } from "../club/club-people";
import { CardRadio } from "./card-radio";
import { ClubCrest } from "./club-crest";
import { EventLogo } from "./event-logo";
import { bestYears, type ClubYear } from "./from-queries";
import type { PastClub } from "./history-view";
import { Trophy } from "./trophy";
import { useFinish } from "./use-finish";
import { useYearLines } from "./year-lines";

/** Lost finals that fit beside the five faces. */
const FINALS = 2;
const FIVE = 5;

/** The best teams of a club, or its best years while it has no titles. */
export function BestYears({
	club,
	years,
	order,
	league,
	year,
	onPick,
}: {
	club: PastClub;
	years: readonly ClubYear[];
	/** The years with something won, the best first. */
	order: readonly number[];
	league: string;
	/** The chosen one. */
	year: number;
	onPick: (year: number) => void;
}) {
	const { t } = useTranslation();
	const group = useId();
	const linesFor = useYearLines();
	const best = bestYears(years, order);
	const title = t(
		best.some(({ titles }) => titles.length)
			? "history.bestTeams"
			: "history.bestYears",
	);
	return (
		<section className="flex min-h-0 flex-col gap-1.5">
			<h2 className="shrink-0 font-semibold text-[15px] leading-none">
				{title}
			</h2>
			{best.length === 0 && (
				<p className="text-[14px] text-muted">{t("history.noYears")}</p>
			)}
			<div
				role="radiogroup"
				aria-label={title}
				className="scroll-edge flex min-h-0 flex-1 flex-col gap-1.5"
			>
				{best.map((entry) => (
					<CardRadio
						key={entry.year}
						group={group}
						label={[entry.year, ...linesFor({ ...entry, league })].join(". ")}
						checked={entry.year === year}
						onPick={() => onPick(entry.year)}
						className={cn(
							"flex h-[54px] shrink-0 cursor-pointer items-stretch overflow-hidden border hover:bg-surface",
							entry.year === year
								? "border-action bg-canvas"
								: "border-transparent bg-panel",
						)}
					>
						<b
							className={cn(
								"grid w-[56px] shrink-0 place-items-center font-bold font-display text-[15px] tracking-[-0.03em]",
								entry.year === year && "text-action",
							)}
						>
							{entry.year}
						</b>
						<span
							aria-hidden="true"
							className="flex min-w-0 flex-1 items-center gap-1"
						>
							<Result year={entry} />
						</span>
						<Faces club={club} players={entry.players} />
					</CardRadio>
				))}
			</div>
		</section>
	);
}

function Result({ year: { titles, lostFinals, place } }: { year: ClubYear }) {
	const finish = useFinish();
	if (titles.length)
		return countsOf(titles).map(([tournament]) => (
			<EventLogo key={tournament} competition={tournament} className="size-6" />
		));
	if (lostFinals.length)
		return countsOf(lostFinals)
			.slice(0, FINALS)
			.map(([tournament]) => (
				<Trophy
					key={tournament}
					tournament={tournament}
					won={false}
					size={28}
				/>
			));
	return (
		place !== null && (
			<b className="font-display text-[14px]">{finish(place)}</b>
		)
	);
}

/** The five, side by side; the crest where one is not known. */
const Faces = ({
	club,
	players,
}: {
	club: PastClub;
	players: ClubYear["players"];
}) => (
	<span aria-hidden="true" className="flex shrink-0 gap-px">
		{Array.from({ length: FIVE }, (_, at) => players[at]).map((player, at) => (
			<span
				key={player?.id ?? at}
				className="grid h-full w-[33px] place-items-center overflow-hidden bg-surface"
			>
				{player ? (
					<Face person={player} club={club} className="size-full" />
				) : (
					<ClubCrest club={club} className="size-5 opacity-25 grayscale" />
				)}
			</span>
		))}
	</span>
);
