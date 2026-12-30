import type { NewsItem } from "@rift-legends/contracts";
import { Clubs, Places, Table } from "./club-drawings";
import { Outcome } from "./outcome-drawing";
import { Lineup, Move, Series, Someone, Trust } from "./people-drawings";

/**
 * What an item tells, drawn from its figure (plan 22; #2044). It fills its
 * parent, a container whose size its own come from; large, it also has the
 * names and figures that need room.
 */
export function Drawing({
	item,
	isLarge = false,
}: {
	item: NewsItem;
	isLarge?: boolean;
}) {
	const { figure } = item;
	const drawn = { item, isLarge };
	switch (figure?.kind) {
		case "series":
			return <Series {...drawn} figure={figure} />;
		case "move":
			return <Move {...drawn} figure={figure} />;
		case "lineup":
			return <Lineup {...drawn} figure={figure} />;
		case "table":
			return <Table {...drawn} figure={figure} />;
		case "trust":
			return <Trust {...drawn} figure={figure} />;
		case "clubs":
			return <Clubs {...drawn} figure={figure} />;
		case "places":
			return <Places {...drawn} figure={figure} />;
		case "outcome":
			return <Outcome {...drawn} figure={figure} />;
		default:
			return <Someone item={item} />;
	}
}
