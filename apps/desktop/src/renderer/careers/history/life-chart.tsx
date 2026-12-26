import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { AwardIcon } from "./award-icon";
import { CardRadio } from "./card-radio";
import { ClubCrest } from "./club-crest";
import type { Honour } from "./history-view";
import type { LifeYear, PlayerLife } from "./player-life";
import { Trophy } from "./trophy";
import { linesOf, useYearLines } from "./year-lines";

// The life of a player, year by year: his trophies over each year, his awards
// under it and his clubs in a row. The card is drawn at a fixed size and
// scales as a whole (`CardFrame`), so these are its pixels.

const WIDTH = 750;
/** Years there is room for in a young career. */
const YEARS = 9;
/** What the trophies of a year can take. */
const TROPHIES = 160;
const TILE = 34;
const GAP = 4;
/** Under the trophies: the year and its awards, then the clubs. */
const UNDER = 60;
const CLUBS = 34;
/** Narrower than this, a year goes without its century. */
const FULL_YEAR = 60;
const AWARDS = 2;

const ORDER = ["worlds", "msi", "firstStand", "league"];
const byWeight = (a: Honour, b: Honour) =>
	ORDER.indexOf(a.event) - ORDER.indexOf(b.event);

function layoutOf({ years, retired }: PlayerLife) {
	const columns = retired ? years.length : Math.max(YEARS, years.length);
	const wide = WIDTH / columns;
	const most = Math.max(
		1,
		...years.map(({ titles, lostFinals }) => titles.length + lostFinals.length),
	);
	const tile = Math.min(TILE, wide - 5, TROPHIES / most - GAP);
	return { columns, wide, tile };
}

export function LifeChart({
	life,
	leagueOf,
	year,
	onPick,
}: {
	life: PlayerLife;
	/** The name of the league of his club that year. */
	leagueOf: (year: LifeYear) => string;
	/** The chosen one. */
	year: number;
	onPick: (year: number) => void;
}) {
	const { t } = useTranslation();
	const group = useId();
	const { years, bands } = life;
	const { columns, wide, tile } = layoutOf(life);
	const first = years[0]?.year ?? year;
	const height = TROPHIES + UNDER;
	const own = years.findIndex(({ real }) => !real);
	const short = wide < FULL_YEAR;
	const labelOf = (one: number) => (short ? `’${String(one).slice(2)}` : one);
	const ahead = Array.from(
		{ length: columns - years.length },
		(_, at) => first + years.length + at,
	);
	return (
		<div
			className="relative shrink-0"
			style={{ width: WIDTH, height: height + CLUBS + 6 }}
		>
			{own >= 0 && (
				<span
					aria-hidden="true"
					className="absolute inset-y-0 bg-canvas/60"
					style={{ left: own * wide, width: (columns - own) * wide - 2 }}
				/>
			)}
			<div
				role="radiogroup"
				aria-label={t("history.yearByYear")}
				className="absolute inset-x-0 top-0 flex"
				style={{ height }}
			>
				{years.map((entry) => (
					<Column
						key={entry.year}
						entry={entry}
						league={leagueOf(entry)}
						label={labelOf(entry.year)}
						width={wide}
						tile={tile}
						group={group}
						chosen={entry.year === year}
						onPick={() => onPick(entry.year)}
					/>
				))}
				{ahead.map((later) => (
					<span
						key={later}
						aria-hidden="true"
						className="pb-9 text-center text-[14px] text-line leading-none"
						style={{ width: wide, alignSelf: "end" }}
					>
						{labelOf(later)}
					</span>
				))}
			</div>
			{bands.map(({ club, from, to }) => {
				const width = (to - from) * wide - 2;
				return (
					<Tooltip key={`${club.id}${from}`} content={club.name}>
						<span
							role="img"
							aria-label={club.name}
							className="absolute bottom-0 flex items-center justify-center gap-2 overflow-hidden bg-surface px-1"
							style={{ left: (from - first) * wide, width, height: CLUBS }}
						>
							<ClubCrest club={club} className="h-6 w-7 shrink-0" />
							{/* Its crest is enough where the name would be cut. */}
							{width > 60 + club.name.length * 8 && (
								<b className="whitespace-nowrap text-[14px]">{club.name}</b>
							)}
						</span>
					</Tooltip>
				);
			})}
		</div>
	);
}

/** A year: his trophies, the year and his awards. */
function Column({
	entry,
	league,
	label,
	width,
	tile,
	group,
	chosen,
	onPick,
}: {
	entry: LifeYear;
	league: string;
	label: string | number;
	width: number;
	tile: number;
	group: string;
	chosen: boolean;
	onPick: () => void;
}) {
	const { t } = useTranslation();
	const { year, real, titles, lostFinals, awards } = entry;
	const lines = [
		...useYearLines()({ ...entry, league }),
		...awards.map(({ award, name }) =>
			t("history.awardIn", {
				award: t(`history.award.${award}`),
				competition: name,
			}),
		),
	];
	const stack = [
		...[...lostFinals].sort(byWeight).map((honour) => ({ honour, won: false })),
		...[...titles]
			.sort((a, b) => byWeight(b, a))
			.map((honour) => ({ honour, won: true })),
	];
	const yearColor = real ? "font-semibold text-muted" : "";
	return (
		<Tooltip
			heading={String(year)}
			extra={linesOf([...lines, ...(real ? [t("history.beforePlayer")] : [])])}
		>
			<CardRadio
				group={group}
				label={[year, ...lines].join(". ")}
				checked={chosen}
				onPick={onPick}
				className={cn(
					"flex shrink-0 cursor-pointer flex-col items-center justify-end hover:bg-surface",
					chosen && "outline-2 outline-action -outline-offset-2",
				)}
				style={{ width }}
			>
				<span
					aria-hidden="true"
					className="flex flex-col items-center"
					style={{ gap: GAP }}
				>
					{stack.map(({ honour: { tournament, name }, won }) => (
						<Trophy
							key={`${name}${won}`}
							tournament={tournament}
							won={won}
							size={tile}
						/>
					))}
				</span>
				<b
					aria-hidden="true"
					className={cn(
						"mt-2.5 text-[14px] leading-none",
						chosen ? "text-action" : yearColor,
					)}
				>
					{label}
				</b>
				<span
					aria-hidden="true"
					className="mt-2 mb-2 flex h-5 items-center justify-center gap-px"
				>
					{awards.slice(0, AWARDS).map(({ award, name }) => (
						<AwardIcon
							key={award + name}
							award={award}
							size={Math.min(20, width / 2 - 2)}
						/>
					))}
				</span>
			</CardRadio>
		</Tooltip>
	);
}
