import type { NewsItem } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { CLUB_CARRY, hasPlayer, usePlayersOf } from "./cover-art";
import type { FigureOf } from "./cover-people";
import type { TileShape } from "./mosaic";
import { RunChain } from "./run-chain";
import { CrestGrid, Fans, InAndOut, PADDED, Places, Table } from "./tile-clubs";
import { Best, EvenPair, Move, Pair, Someone } from "./tile-people";

// The small pictures of the news (plan 22; #2255): the same people and clubs
// as in a cover, without the colours of the clubs, which are only for it.

interface Art {
	readonly item: NewsItem;
	readonly shape: TileShape;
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
		<EvenPair sides={sides} />
	) : (
		<CrestGrid clubs={[club, rival]} columns={2} className={PADDED} />
	);
}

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
