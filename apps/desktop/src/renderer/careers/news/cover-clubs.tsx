import type { NewsItem } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { clubColours, LIGHT, NIGHT } from "../../assets/club-colours";
import { CompetitionLogo } from "../../competition/competition-logo";
import { competitionName } from "../../competition/names";
import { Stand, StandCrests } from "../../fans/stand";
import { useMoney } from "../../money";
import { CellCrest, Night, Slab, Zone } from "./cover-parts";
import { DIM } from "./drawing-parts";
import { useCast } from "./news-data";
import type { FigureOf } from "./news-people";

// The covers with clubs and no people (plan 22; #2255).

/** The lit side, where the clubs that go on are. */
const LIT = "#151a28";

/** Up to how many clubs a crest is this wide and this tall. */
const SIZES = [
	[1, 260, 200],
	[2, 200, 150],
	[4, 124, 92],
] as const;
const CELL = [Number.POSITIVE_INFINITY, 88, 64] as const;

/** Crests in `columns`, over the box of `className`. */
function Crests({
	clubs,
	columns,
	isDim = false,
	className,
}: {
	clubs: readonly string[];
	columns: number;
	isDim?: boolean;
	className: string;
}) {
	const [, width, height] =
		SIZES.find(([most]) => clubs.length <= most) ?? CELL;
	return (
		<span
			className={cn(
				"absolute grid [container-type:size]",
				isDim && DIM,
				className,
			)}
			style={
				{
					gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
					"--w": `min(${80 / columns}cqw, calc(${width} * var(--u)))`,
					"--h": `min(${74 / Math.ceil(clubs.length / columns)}cqh, calc(${height} * var(--u)))`,
				} as CSSProperties
			}
		>
			{clubs.map((club) => (
				<span key={club} className="grid min-h-0 min-w-0 place-items-center">
					<CellCrest club={club} className="h-(--h) w-(--w)" />
				</span>
			))}
		</span>
	);
}

/** As many columns as the first limit that `count` does not reach. */
const columnsOf = (count: number, limits: readonly number[]) =>
	1 + limits.filter((limit) => count > limit).length;

/** Who goes on in the light, who is out in the dark, or those that there are. */
export function ClubsCover({
	left,
	out = [],
}: {
	left: readonly string[];
	out?: readonly string[];
}) {
	if (!out.length || !left.length) {
		const clubs = left.length ? left : out;
		return (
			<>
				<Zone colour={left.length ? LIT : NIGHT} />
				<Slab colour={LIGHT} left={8} width={2.6} />
				<Slab colour={LIGHT} left={89} width={2.6} />
				<Crests
					clubs={clubs}
					columns={columnsOf(clubs.length, [1, 2, 3, 12, 15])}
					className="inset-x-[17%] inset-y-[10%]"
					isDim={!left.length}
				/>
			</>
		);
	}
	return (
		<>
			<Zone colour={LIT} />
			<Slab colour={NIGHT} left={60} />
			<Slab colour={LIGHT} left={58} width={2.6} />
			<Crests
				clubs={left}
				columns={columnsOf(left.length, [2, 4, 9, 16])}
				className="inset-y-[8%] left-[5%] w-[47%]"
			/>
			<Crests
				clubs={out}
				columns={columnsOf(out.length, [3, 8])}
				className="inset-y-[8%] right-[5%] left-[66%]"
				isDim
			/>
		</>
	);
}

/** Two clubs face to face, without anyone of theirs. */
export function VersusCover({
	clubs: [one, other],
}: {
	clubs: [string, string];
}) {
	const place = "absolute top-[23%] flex h-[54%] w-[24%] justify-center";
	return (
		<>
			<Zone colour={clubColours(one).zone} />
			<Slab colour={clubColours(one).field} left={42} width={6} />
			<Slab colour={clubColours(other).field} left={50} width={6} />
			<Slab colour={clubColours(other).zone} left={57.4} />
			<span className={cn(place, "left-[11%]")}>
				<CellCrest
					club={one}
					on={clubColours(one).zone}
					className="h-[54cqh] w-[24cqw]"
				/>
			</span>
			<span className={cn(place, "right-[9%]")}>
				<CellCrest
					club={other}
					on={clubColours(other).zone}
					className="h-[54cqh] w-[24cqw]"
				/>
			</span>
		</>
	);
}

/** Each league with one more place, over the club that won it for them. */
export const PlacesCover = ({
	leagues,
}: Pick<FigureOf<"places">, "leagues">) => (
	<>
		<Zone colour={LIT} />
		<Slab colour={LIGHT} left={8} width={2.6} />
		<Slab colour={LIGHT} left={89} width={2.6} />
		<span className="absolute inset-x-[16%] inset-y-[12%] flex justify-evenly">
			{leagues.map(({ league, club }) => (
				<span
					key={`${league} ${club}`}
					className="flex flex-col items-center justify-center gap-[8cqh]"
				>
					<CompetitionLogo id={league} className="h-[20cqh] w-[16cqw]" />
					{club !== null && (
						<CellCrest club={club} className="h-[36cqh] w-[18cqw]" />
					)}
				</span>
			))}
		</span>
	</>
);

/** Room over the tallest column for its crest, in percent of the picture. */
const TALLEST = 62;
const SHORTEST = 6;

/** What each club paid: a strip of its colour as tall as that, and the sum. */
export function SpentCover({ rows }: Pick<FigureOf<"table">, "rows">) {
	const { short } = useMoney();
	const most = Math.max(1, ...rows.map(({ value }) => value));
	return (
		<Night>
			<span className="absolute inset-x-0 bottom-0 h-[calc(34*var(--u))] bg-canvas" />
			<span className="absolute inset-y-0 inset-x-[calc(26*var(--u))] flex justify-evenly gap-[calc(6*var(--u))]">
				{rows.map(({ club, value }) => (
					<span key={club} className="flex h-full w-1/5 min-w-0 flex-col">
						<span className="flex min-h-0 flex-1 flex-col items-center justify-end gap-[4cqh]">
							<CellCrest club={club} className="h-[17cqh] w-[13cqw]" />
							<i
								aria-hidden="true"
								className="w-3/5 skew-x-[-11deg]"
								style={{
									background: clubColours(club).field,
									height: `${Math.max(SHORTEST, (TALLEST * value) / most)}%`,
								}}
							/>
						</span>
						<b className="relative grid h-[calc(34*var(--u))] shrink-0 place-items-center whitespace-nowrap font-semibold tabular-nums [font-size:calc(14*var(--u))]">
							{short(value)}
						</b>
					</span>
				))}
			</span>
		</Night>
	);
}

/** The stand of the league, with the fans of the club lit. */
export function FansCover({
	rows,
	values: { club = "", competition = "" },
}: Pick<FigureOf<"table">, "rows"> & Pick<NewsItem, "values">) {
	const { t } = useTranslation();
	const cast = useCast();
	const fans = {
		clubs: rows.map(({ club: team, value }) => ({ team, fans: value })),
		team: club,
		moved: null,
	};
	const text = {
		league: competitionName(t, competition),
		clubName: cast.teamName,
	};
	const layer = "absolute inset-0 size-full";
	return (
		<Night>
			<span className="absolute inset-[4%] flex items-center justify-center">
				<span className="relative block aspect-[1038/486] max-h-full w-full max-w-[196cqh]">
					<Stand fans={fans} size="big" className={layer} />
					<StandCrests fans={fans} text={text} className={layer} />
				</span>
			</span>
		</Night>
	);
}
