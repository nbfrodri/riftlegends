import type { SeasonStop } from "@rift-legends/contracts";
import { nextSlot } from "../competition/season-views";
import type { careerCore, Fact } from "./career.fixtures";

// «Continuar» as the app drives it (plan 14, A1; plan 17, P8): one command a
// day until a stop that was not there when it was pressed. The app also holds
// at what its day brings before the first command (`advance-stop.test.tsx`).

type Game = Pick<
	ReturnType<typeof careerCore>,
	"attempt" | "send" | "query" | "season"
>;

const stopsOf = (game: Pick<Game, "query">) =>
	(game.query("season.overview", {}).stops ?? []) as SeasonStop[];

const stopKey = ({ kind, id }: SeasonStop) => `${kind}/${id}`;

/**
 * Plays until a new stop, a series of the user's or the end of the season.
 * `each` looks at every block it plays.
 */
export function pressContinue(
	game: Game,
	{
		maxSeries,
		each = () => {},
	}: {
		readonly maxSeries?: () => number;
		readonly each?: (facts: readonly Fact[]) => void;
	} = {},
): { readonly facts: Fact[]; readonly stops: readonly SeasonStop[] } {
	const facts: Fact[] = [];
	const seen = new Set(stopsOf(game).map(stopKey));
	for (;;) {
		const { day } = game.query("season.overview", {}) as { day: number | null };
		const waits = day === null || game.season()?.season?.pending;
		if (waits && !facts.length) throw new Error("There is no day to play");
		if (day === null || waits) return { facts, stops: [] };
		const block = game.send("season.playDay", {
			day,
			...(maxSeries && { maxSeries: maxSeries() }),
		});
		facts.push(...block);
		each(block);
		const stops = stopsOf(game).filter((stop) => !seen.has(stopKey(stop)));
		const closed = game.query("season.overview", {}).day !== day;
		if (closed && stops.length) return { facts, stops };
	}
}

/** Plays the market's days before the next series (plan 17, W6). */
export function toNextSeries(game: Pick<Game, "send" | "query" | "season">) {
	const facts: Fact[] = [];
	for (;;) {
		const season = game.season()?.season;
		const { day } = game.query("season.overview", {});
		if (!season || day === null || nextSlot(season)?.day === day) return facts;
		facts.push(...game.send("season.playDay", { day }));
	}
}
