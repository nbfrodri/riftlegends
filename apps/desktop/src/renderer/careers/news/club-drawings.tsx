import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { CompetitionLogo } from "../../competition/competition-logo";
import { competitionName } from "../../competition/names";
import { Stand, StandCrests } from "../../fans/stand";
import { useMoney } from "../../money";
import { Crest, type Drawn, display } from "./drawing-parts";
import { useCast } from "./news-data";

// The drawings of the news about clubs and leagues (#2044).

type Table = Drawn<"table">;

export const Table = (drawn: Table) =>
	drawn.figure.unit === "fans" ? <Fans {...drawn} /> : <Podium {...drawn} />;

/** How tall a column is, in percent of the drawing. */
const COLUMN = { least: 26, most: 62 };

/** The first clubs and the user's, as tall as their points or what they paid. */
function Podium({ figure: { rows, unit }, isLarge }: Table) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const points = rows.map(({ value }) => value);
	const least = Math.min(...points);
	const range = Math.max(1, Math.max(...points) - least);
	const height = (value: number) =>
		points.length === 1
			? COLUMN.most
			: COLUMN.least + ((COLUMN.most - COLUMN.least) * (value - least)) / range;
	return (
		<span className="absolute inset-x-[4%] inset-y-0 flex items-end justify-center gap-[1.4cqw]">
			{rows.map(({ club, place, value, own }) => (
				<span
					key={club}
					className="flex h-full min-w-0 max-w-[25cqw] flex-1 flex-col items-center justify-end gap-[3cqh]"
				>
					<Crest club={club} className="h-[20cqh] w-[17cqw]" />
					<span
						className={cn(
							"flex w-full flex-col items-center pt-[4cqh]",
							own ? "bg-action text-on-action" : "bg-line",
						)}
						style={{ height: `${height(value)}%` }}
					>
						<b className={cn("text-[max(13px,min(5cqw,10cqh))]", display)}>
							{t("career.fans.finish", { count: place, ordinal: true })}
						</b>
						{isLarge && (
							<span className="mt-[2cqh] text-[max(14px,min(2.8cqw,6cqh))] tabular-nums leading-none">
								{unit === "spent" ? short(value) : value}
							</span>
						)}
					</span>
				</span>
			))}
		</span>
	);
}

/** The stand of the league, with the fans of the club lit. */
function Fans({ figure: { rows }, item, isLarge }: Table) {
	const { t } = useTranslation();
	const cast = useCast();
	const { club = "", place, competition = "" } = item.values;
	const fans = {
		clubs: rows.map(({ club: team, value }) => ({ team, fans: value })),
		team: club,
		moved: null,
	};
	if (!isLarge)
		return (
			<Stand
				fans={fans}
				size="strip"
				className="absolute inset-0 m-auto h-[90%] w-[88%]"
			/>
		);
	const layer = "absolute inset-0 size-full";
	return (
		<span className="absolute inset-[3%] flex items-center justify-center">
			<span className="relative block aspect-[1038/486] max-h-full w-full max-w-[200cqh]">
				<Stand fans={fans} size="big" className={layer} />
				<StandCrests
					fans={fans}
					text={{
						league: competitionName(t, competition),
						clubName: cast.teamName,
					}}
					className={layer}
				/>
				<span className="absolute inset-x-0 top-[70%] flex flex-col items-center gap-[2cqh]">
					<Crest club={club} className="h-[8cqh] w-[10cqw]" />
					{place !== undefined && (
						<b className={cn("text-[8cqw]", display)}>
							{t("career.fans.place", { count: place, ordinal: true })}
						</b>
					)}
				</span>
			</span>
		</span>
	);
}

/** The most clubs drawn in two columns, and in three. */
const ROWS_OF = { few: 4, most: 9 };
const columnsOf = (count: number) =>
	count <= ROWS_OF.few ? 2 : count <= ROWS_OF.most ? 3 : 4;

/** The clubs of a competition, dim those that are out. */
export function Clubs({ figure: { clubs }, item }: Drawn<"clubs">) {
	const { competition } = item.values;
	const columns = columnsOf(clubs.length);
	const rows = Math.ceil(clubs.length / columns);
	return (
		<span className="absolute inset-0 flex items-center justify-center gap-[6cqw]">
			{competition !== undefined && (
				<CompetitionLogo id={competition} className="size-[min(24cqw,52cqh)]" />
			)}
			<span
				className="grid place-items-center gap-x-[3cqw] gap-y-[4cqh]"
				style={{ gridTemplateColumns: `repeat(${columns}, auto)` }}
			>
				{clubs.map(({ club, isOut }) => (
					<span
						key={club}
						className={cn(
							"flex",
							isOut && "opacity-50 brightness-200 grayscale",
						)}
						style={{ height: `min(${Math.min(30, 76 / rows)}cqh, 14cqw)` }}
					>
						<Crest
							club={club}
							className={cn("h-full", columns > 3 ? "w-[11cqw]" : "w-[14cqw]")}
						/>
					</span>
				))}
			</span>
		</span>
	);
}

/** An event, and each league with a place in it with the club that has it. */
export function Places({ figure: { leagues }, item }: Drawn<"places">) {
	const { competition } = item.values;
	const height = `min(${Math.min(34, 82 / leagues.length)}cqh, 17cqw)`;
	return (
		<span className="absolute inset-0 flex items-center justify-center gap-[7cqw]">
			{competition !== undefined && (
				<CompetitionLogo id={competition} className="size-[min(27cqw,60cqh)]" />
			)}
			<span className="grid gap-[3cqh]">
				{leagues.map(({ league, club }) => (
					<span
						key={`${league} ${club}`}
						className="flex items-center gap-[4cqw] bg-canvas px-[4cqw] py-[min(3cqh,2cqw)]"
						style={{ height }}
					>
						<CompetitionLogo
							id={league}
							className="h-full w-[min(24cqh,12cqw)]"
						/>
						{club !== null && (
							<Crest club={club} className="h-full w-[14cqw]" />
						)}
					</span>
				))}
			</span>
		</span>
	);
}
