import type { NewsItem } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { CompetitionLogo } from "../../competition/competition-logo";
import { Stand } from "../../fans/stand";
import { CellCrest } from "./cover-parts";
import { DIM, display } from "./drawing-parts";
import { TONES, toneOf } from "./kinds";
import { useCast } from "./news-data";
import type { FigureOf } from "./news-people";

// The small pictures of the news with clubs alone (plan 22; #2255).

type Told = { readonly item: NewsItem };

/** Crests alone, each as large as its cell lets it. */
export function CrestGrid({
	clubs,
	columns,
	className,
}: {
	clubs: readonly string[];
	columns: number;
	className: string;
}) {
	return (
		<span
			className={cn("grid min-h-0 min-w-0 gap-[calc(5*var(--u))]", className)}
			style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
		>
			{clubs.map((club) => (
				<span
					key={club}
					className="grid min-h-0 min-w-0 place-items-center [container-type:size]"
				>
					<CellCrest
						club={club}
						className="h-[min(80cqh,calc(62*var(--u)))] w-[min(80cqw,calc(86*var(--u)))]"
					/>
				</span>
			))}
		</span>
	);
}

export const PADDED =
	"absolute inset-x-[calc(12*var(--u))] inset-y-[calc(10*var(--u))]";

/** Who goes on and, on the dark and in grey, who is out. */
export function InAndOut({ clubs }: Pick<FigureOf<"clubs">, "clubs">) {
	const of = (isOut: boolean) =>
		clubs.filter((one) => one.isOut === isOut).map(({ club }) => club);
	const [left, out] = [of(false), of(true)];
	return (
		<span className={cn(PADDED, "flex gap-[calc(12*var(--u))]")}>
			{left.length > 0 && (
				<CrestGrid
					clubs={left}
					columns={columnsOf(left.length, out.length ? 4 : 8)}
					className="flex-[1.15]"
				/>
			)}
			{out.length > 0 && (
				<span className="flex min-w-0 flex-1 bg-canvas p-[calc(6*var(--u))]">
					<CrestGrid
						clubs={out}
						columns={columnsOf(out.length, 6)}
						className={cn("flex-1", DIM)}
					/>
				</span>
			)}
		</span>
	);
}

/** Two, three or, past `three` clubs of each, as many as keep them large. */
const columnsOf = (count: number, three: number) =>
	count <= 2 ? count : count <= 4 && three <= 4 ? 2 : count <= 9 ? 3 : 5;

/** How many rows of a table are drawn. */
const ROWS = 3;

/** The first clubs, larger the one it is about; or what each of them paid. */
export function Table({
	item,
	figure: { rows, unit },
}: Told & { figure: FigureOf<"table"> }) {
	const { t } = useTranslation();
	const { teamName } = useCast();
	const { club } = item.values;
	const first = rows.slice(0, ROWS);
	const told = rows.find((row) => row.club === club);
	const shown =
		told && !first.includes(told) ? [...first.slice(0, -1), told] : first;
	const most = Math.max(1, ...rows.map(({ value }) => value));
	return (
		<span className="absolute inset-0 flex flex-col justify-center gap-[5cqh] px-[calc(16*var(--u))]">
			{shown.map((row) => {
				const isTold = row.club === club;
				return (
					<span
						key={row.club}
						className={cn(
							"flex h-[24cqh] items-center gap-[calc(12*var(--u))]",
							!isTold && "text-muted",
						)}
					>
						<b
							className={cn(
								"w-[calc(34*var(--u))] [font-size:calc(17*var(--u))]",
								display,
							)}
						>
							{t("career.fans.finish", { count: row.place, ordinal: true })}
						</b>
						<CellCrest
							club={row.club}
							className={cn(
								"w-[calc(48*var(--u))]",
								isTold
									? "h-[min(24cqh,calc(38*var(--u)))]"
									: "h-[min(18cqh,calc(28*var(--u)))]",
							)}
						/>
						{unit === "spent" ? (
							<span className="h-[calc(14*var(--u))] min-w-0 flex-1">
								<i
									className={cn(
										"block h-full",
										isTold ? TONES[toneOf(item)] : "bg-muted",
									)}
									style={{ width: `${(100 * row.value) / most}%` }}
								/>
							</span>
						) : (
							<span
								className={cn(
									"min-w-0 truncate [font-size:max(13px,calc(14*var(--u)))]",
									isTold && "font-semibold",
								)}
							>
								{teamName(row.club)}
							</span>
						)}
					</span>
				);
			})}
		</span>
	);
}

export function Places({
	item,
	leagues,
}: Told & Pick<FigureOf<"places">, "leagues">) {
	if (item.class === "qualified") {
		const clubs = leagues.flatMap(({ club }) => club ?? []);
		return (
			<CrestGrid
				clubs={clubs}
				columns={columnsOf(clubs.length, 8)}
				className={PADDED}
			/>
		);
	}
	return (
		<span className={cn(PADDED, "flex justify-evenly")}>
			{leagues.map(({ league, club }) => (
				<span
					key={`${league} ${club}`}
					className="flex min-w-0 flex-col items-center justify-center gap-[8cqh]"
				>
					<CompetitionLogo id={league} className="h-[26cqh] w-[18cqw]" />
					{club !== null && (
						<CellCrest club={club} className="h-[38cqh] w-[22cqw]" />
					)}
				</span>
			))}
		</span>
	);
}

/** The strips of the league's fans, as wide as each club has of them. */
export const Fans = ({
	rows,
	club,
}: { club: string | undefined } & Pick<FigureOf<"table">, "rows">) => (
	<Stand
		fans={{
			clubs: rows.map((row) => ({ team: row.club, fans: row.value })),
			team: club ?? "",
			moved: null,
		}}
		size="strip"
		className="absolute inset-0 m-auto h-[90%] w-[88%]"
	/>
);
