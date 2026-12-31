import type { NewsItem } from "@rift-legends/contracts";
import { Newspaper } from "lucide-react";
import {
	ClubsCover,
	FansCover,
	PlacesCover,
	SpentCover,
	VersusCover,
} from "./cover-clubs";
import { DuelCover, EvenCover, MoveCover } from "./cover-duel";
import { Night } from "./cover-parts";
import { BestCover, BossCover, FiveCover, PersonCover } from "./cover-people";
import { toneOf } from "./kinds";
import {
	type FigureOf,
	hasPlayer,
	isOfManager,
	popularityOf,
	useManagerOf,
	usePlayersOf,
	useSidesOf,
} from "./news-people";
import { OutcomeOver } from "./outcome-over";

// Which cover each story has (plan 22; #2255), from its figure and its class.

/** A club with its five, or the news when there is no club either. */
export function ClubCover({
	item,
	club,
	isLow = false,
}: {
	item: NewsItem | null;
	club: string | undefined;
	isLow?: boolean;
}) {
	const playersOf = usePlayersOf(item);
	if (club === undefined)
		return (
			<Night>
				<Newspaper
					aria-hidden="true"
					strokeWidth={1.2}
					className="absolute inset-0 m-auto size-[40cqh] text-line"
				/>
			</Night>
		);
	return (
		<FiveCover
			club={club}
			players={playersOf(club)}
			best={item?.class === "title" ? item.values.player : undefined}
			isLow={isLow}
		/>
	);
}

function Duel({ sides: [winner, loser] }: FigureOf<"series">) {
	return hasPlayer(winner) && hasPlayer(loser) ? (
		<DuelCover winner={winner} loser={loser} />
	) : (
		<VersusCover clubs={[winner.club, loser.club]} />
	);
}

function Final({ item, clubs }: { item: NewsItem; clubs: [string, string] }) {
	const sides = useSidesOf(item)(clubs);
	return sides ? <EvenCover sides={sides} /> : <VersusCover clubs={clubs} />;
}

function Lineup({
	item,
	players,
}: { item: NewsItem } & Pick<FigureOf<"lineup">, "players">) {
	const { player, club } = item.values;
	const [who] = item.people.filter(({ id }) => id === player);
	const isIn = players.some((one) => one.player === player);
	// The best of the year may not be in the team of the year.
	if (player !== undefined && !isIn && club !== undefined)
		return (
			<PersonCover who={who ?? { kind: "player", id: player }} club={club} />
		);
	return <BestCover players={players} best={player} />;
}

function Clubs({
	item,
	clubs,
}: { item: NewsItem } & Pick<FigureOf<"clubs">, "clubs">) {
	const { club, rival } = item.values;
	if (club !== undefined && rival !== undefined)
		return item.template === "playoffsFinal" ? (
			<Final item={item} clubs={[club, rival]} />
		) : (
			<VersusCover clubs={[club, rival]} />
		);
	const of = (isOut: boolean) =>
		clubs.filter((one) => one.isOut === isOut).map((one) => one.club);
	return <ClubsCover left={of(false)} out={of(true)} />;
}

const Places = ({
	item,
	leagues,
}: { item: NewsItem } & Pick<FigureOf<"places">, "leagues">) =>
	item.class === "qualified" ? (
		<ClubsCover left={leagues.flatMap(({ club }) => club ?? [])} />
	) : (
		<PlacesCover leagues={leagues} />
	);

/** Of someone with no figure: how known they are, or who manages a club. */
function Someone({ item }: { item: NewsItem }) {
	const managerOf = useManagerOf();
	const { club = item.clubs[0] } = item.values;
	// Who arrives is after who leaves.
	const who = item.people.at(-1);
	if (club === undefined) return <ClubCover item={item} club={undefined} />;
	if (isOfManager(item))
		return (
			<BossCover
				{...managerOf(item, club)}
				club={club}
				trust={item.figure?.kind === "trust" ? item.figure.share : undefined}
			/>
		);
	if (!who || who.kind === "manager")
		return <ClubCover item={item} club={club} isLow={isLow(item)} />;
	return <PersonCover who={who} club={club} level={popularityOf(item)} />;
}

/** The end of a table that leaves a club out is as sad as a run of losses. */
const isLow = (item: NewsItem) =>
	toneOf(item) === "bad" ||
	item.template === "regularOut" ||
	item.template === "regularMissed";

/** The classes told with a whole club, whatever their figure. */
const OF_A_CLUB: readonly NewsItem["class"][] = [
	...(["title", "regular", "ranking", "streak"] as const),
];

export function CoverArt({ item }: { item: NewsItem }) {
	const { figure, values } = item;
	const { club = item.clubs[0] } = values;
	if (OF_A_CLUB.includes(item.class))
		return <ClubCover item={item} club={club} isLow={isLow(item)} />;
	switch (figure?.kind) {
		case "series":
			return <Duel {...figure} />;
		case "move":
			return (
				<MoveCover who={item.people[0]} from={figure.from} to={figure.to} />
			);
		case "lineup":
			return <Lineup item={item} players={figure.players} />;
		case "clubs":
			return <Clubs item={item} clubs={figure.clubs} />;
		case "places":
			return <Places item={item} leagues={figure.leagues} />;
		case "table":
			return figure.unit === "spent" ? (
				<SpentCover rows={figure.rows} />
			) : (
				<FansCover rows={figure.rows} values={values} />
			);
		case "outcome":
			return (
				<>
					<Someone item={item} />
					<OutcomeOver figure={figure} />
				</>
			);
		default:
			return <Someone item={item} />;
	}
}
