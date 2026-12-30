import type { NewsItem } from "@rift-legends/contracts";
import { ratingText } from "@rift-legends/i18n";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CompetitionLogo } from "../../competition/competition-logo";
import { Stand } from "../../fans/stand";
import { EndMark } from "../mail/end-mark";
import type { Ending } from "../mail/letter";
import { CLUB_CARRY, hasPlayer, usePlayersOf } from "./cover-art";
import { CellCrest, ClubFive, Portrait } from "./cover-parts";
import type { FigureOf, Side } from "./cover-people";
import { Crest, DIM, display } from "./drawing-parts";
import { TONES, toneOf } from "./kinds";
import type { TileShape } from "./mosaic";
import { useCast } from "./news-data";
import { RunChain } from "./run-chain";

// The small pictures of the news (plan 22; #2255): the same people and clubs
// as in a cover, without the colours of the clubs, which are only for it.

interface Art {
	readonly item: NewsItem;
	readonly shape: TileShape;
}

/** The winner and, smaller and grey, the other one. */
const Pair = ({ sides: [winner, loser] }: { sides: readonly [Side, Side] }) => (
	<span className="absolute inset-0 mx-auto flex max-w-[320cqh] items-end justify-center gap-[2%]">
		<Portrait
			id={winner.player}
			club={winner.club}
			className="h-full w-[52%]"
		/>
		<Portrait
			id={loser.player}
			club={loser.club}
			className="h-[78%] w-[44%] brightness-[.7] grayscale"
		/>
	</span>
);

/** Crests alone, each as large as its cell lets it. */
function CrestGrid({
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

const PADDED =
	"absolute inset-x-[calc(12*var(--u))] inset-y-[calc(10*var(--u))]";

/** Who goes on and, on the dark and in grey, who is out. */
function InAndOut({ clubs }: Pick<FigureOf<"clubs">, "clubs">) {
	const of = (isOut: boolean) =>
		clubs.filter((one) => one.isOut === isOut).map(({ club }) => club);
	const [left, out] = [of(false), of(true)];
	return (
		<span className={cn(PADDED, "flex gap-[calc(12*var(--u))]")}>
			<CrestGrid
				clubs={left}
				columns={columnsOf(left.length, out.length ? 4 : 8)}
				className="flex-[1.15]"
			/>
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

/** Someone between the club they leave and the one they join. */
const Between = ({
	left,
	right,
	children,
}: {
	left?: ReactNode;
	right?: ReactNode;
	children: ReactNode;
}) => (
	<span className="absolute inset-x-[5%] inset-y-0 flex items-end justify-between">
		<span className="flex w-[18%] self-center">{left}</span>
		{children}
		<span className="flex w-[18%] justify-end self-center">{right}</span>
	</span>
);
const IN_SLOT = "h-[42cqh] w-[17cqw]";
const MIDDLE = "h-full w-1/2";

function Move({ item, from, to }: Pick<Art, "item"> & FigureOf<"move">) {
	const [who] = item.people;
	return (
		<Between
			left={
				from !== null && (
					<Crest club={from} className={cn(IN_SLOT, to !== null && DIM)} />
				)
			}
			right={to !== null && <Crest club={to} className={IN_SLOT} />}
		>
			{who && (
				<Portrait
					id={who.id}
					club={to ?? from}
					kind={who.kind === "player" ? "player" : "staff"}
					className={cn(MIDDLE, to === null && "grayscale")}
				/>
			)}
		</Between>
	);
}

/** The five of a week with their rating, or of a year. */
function Best({
	players,
	best,
	isTall,
}: { best: string | undefined; isTall: boolean } & Pick<
	FigureOf<"lineup">,
	"players"
>) {
	const { i18n } = useTranslation();
	return (
		<span
			className={cn(
				"absolute inset-x-[calc(6*var(--u))] inset-y-0 mx-auto flex max-w-[560cqh] items-end gap-0.5",
				// Three over two: in a line they would be small in so tall a place.
				isTall &&
					"flex-wrap justify-center *:h-[49.5%]! *:w-[calc(33.3%-2px)] *:flex-none!",
			)}
		>
			{players.map(({ player, club, rating }) => {
				const isBest = player === best;
				return (
					<span
						key={player}
						className={cn(
							"flex min-w-0 flex-col",
							isBest ? "h-full flex-[1.25]" : "h-[88%] flex-1",
						)}
					>
						<Portrait id={player} club={club} className="min-h-0 flex-1" />
						{rating !== undefined && (
							<b
								className={cn(
									"py-[calc(6*var(--u))] text-center [font-size:calc(17*var(--u))]",
									display,
									isBest && "text-warn",
								)}
							>
								{ratingText(rating, i18n.language)}
							</b>
						)}
					</span>
				);
			})}
		</span>
	);
}

/** How many rows of a table are drawn. */
const ROWS = 3;

/** The first clubs, larger the one it is about; or what each of them paid. */
function Table({
	item,
	figure: { rows, unit },
}: Pick<Art, "item"> & { figure: FigureOf<"table"> }) {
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
						<Crest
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

const ENDS: Readonly<Record<FigureOf<"outcome">["outcome"], Ending>> = {
	...{ kept: "good", won: "good", broken: "bad", lost: "bad" },
	void: "other",
};
/** Of the four steps of the popularity, how many each one has. */
const STEPS = [4, 3, 2, 1];

/** What someone has at their right: how known, how trusted or how it ended. */
function Beside({ item }: Pick<Art, "item">) {
	const { figure } = item;
	if (figure?.kind === "outcome")
		return (
			<span className="self-center">
				<EndMark end={ENDS[figure.outcome]} size={40} />
			</span>
		);
	if (figure?.kind === "trust")
		return (
			<span className="flex h-[78cqh] w-[calc(26*var(--u))] items-end self-center bg-line">
				<i
					className="w-full bg-bad"
					style={{ height: `${figure.share / 100}%` }}
				/>
			</span>
		);
	if (item.class !== "popularity") return null;
	const level = item.template === "legend" ? 4 : 3;
	return (
		<span className="grid h-[78cqh] gap-[calc(5*var(--u))] self-center">
			{STEPS.map((step) => (
				<i
					key={step}
					className={cn(
						"w-[calc(26*var(--u))]",
						step <= level ? "bg-warn" : "bg-line",
					)}
				/>
			))}
		</span>
	);
}

function Someone({ item }: Pick<Art, "item">) {
	const { club = item.clubs[0], manager, hired } = item.values;
	const who = item.people.at(-1);
	const isManager = item.class === "manager" || item.class === "danger";
	const known = toneOf(item) === "bad" ? manager : (hired ?? manager);
	const crest = club !== undefined && <Crest club={club} className={IN_SLOT} />;
	if (!isManager && (!who || who.kind === "manager"))
		return <Five item={item} club={club} />;
	const isIn = isManager && toneOf(item) === "good";
	return (
		<Between
			left={!isIn && crest}
			right={isIn ? crest : <Beside item={item} />}
		>
			<Portrait
				id={(isManager ? known?.id : who?.id) ?? club ?? ""}
				name={isManager ? known?.nick : undefined}
				club={club}
				kind={isManager || who?.kind !== "player" ? "staff" : "player"}
				className={MIDDLE}
			/>
		</Between>
	);
}

function Five({
	item,
	club,
}: Pick<Art, "item"> & { club: string | undefined }) {
	const playersOf = usePlayersOf(item);
	if (club === undefined) return null;
	const players = playersOf(club);
	return players.length > 0 ? (
		<ClubFive
			club={club}
			players={players}
			best={item.class === "title" ? item.values.player : undefined}
			className="absolute! inset-x-[4%] bottom-0 h-[92%]"
		/>
	) : (
		<CrestGrid clubs={[club]} columns={1} className={PADDED} />
	);
}

function Clubs({
	item,
	clubs,
}: Pick<Art, "item"> & Pick<FigureOf<"clubs">, "clubs">) {
	const playersOf = usePlayersOf(item);
	const { club, rival } = item.values;
	if (item.template !== "playoffsFinal" || !club || !rival)
		return <InAndOut clubs={clubs} />;
	const sides = [club, rival].map((id) => {
		const players = playersOf(id);
		return { club: id, player: players[CLUB_CARRY] ?? players[0] ?? null };
	});
	return sides.every(hasPlayer) ? (
		<span className="absolute inset-0 mx-auto flex max-w-[320cqh] items-end justify-center gap-[2%]">
			{sides.map((side) => (
				<Portrait
					key={side.club}
					id={side.player}
					club={side.club}
					className="h-full w-[48%]"
				/>
			))}
		</span>
	) : (
		<CrestGrid clubs={[club, rival]} columns={2} className={PADDED} />
	);
}

function Places({
	item,
	leagues,
}: Pick<Art, "item"> & Pick<FigureOf<"places">, "leagues">) {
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
const Fans = ({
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

/** The most series of a streak in one line where there is little room. */
const LINE = 5;

export function TileArt({ item, shape }: Art) {
	const { figure, values } = item;
	switch (figure?.kind) {
		case "series": {
			const [winner, loser] = figure.sides;
			return hasPlayer(winner) && hasPlayer(loser) ? (
				<Pair sides={[winner, loser]} />
			) : (
				<CrestGrid
					clubs={[winner.club, loser.club]}
					columns={2}
					className={PADDED}
				/>
			);
		}
		case "move":
			return <Move item={item} {...figure} />;
		case "run": {
			const isTwoLines =
				(shape === "side" || shape === "tall") && figure.series.length > LINE;
			return (
				<RunChain
					series={shape === "slim" ? figure.series.slice(-LINE) : figure.series}
					className={cn(
						"absolute inset-x-[calc(10*var(--u))] inset-y-0 content-center items-center justify-center *:min-w-0",
						isTwoLines
							? "flex-wrap *:w-[calc(25%-3*var(--u))] *:py-[calc(5*var(--u))]"
							: "*:max-w-[calc(74*var(--u))] *:flex-1",
					)}
				/>
			);
		}
		case "clubs":
			return <Clubs item={item} clubs={figure.clubs} />;
		case "places":
			return <Places item={item} leagues={figure.leagues} />;
		case "lineup":
			return (
				<Best
					players={figure.players}
					best={values.player}
					isTall={shape === "tall"}
				/>
			);
		case "table":
			return figure.unit === "fans" ? (
				<Fans rows={figure.rows} club={values.club} />
			) : (
				<Table item={item} figure={figure} />
			);
		default:
			return <Someone item={item} />;
	}
}
