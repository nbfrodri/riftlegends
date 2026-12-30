import { type BracketView, competitionSchema } from "@rift-legends/contracts";
import type { RunningSeason } from "./handlers";
import { stageEntries } from "./season";
import { type StageRef, stageKey } from "./stage-model";
import { PRESETS, presetPlaces } from "./tournament";

type Seed = NonNullable<BracketView["entrySeeds"]>[string];

/** Tournament mode fixes chosen teams in the preset's original slot order. */
function fixedSeats(season: RunningSeason, event: string) {
	if (season.formats.length !== 1 || !Object.hasOwn(PRESETS, event)) return [];
	const preset = PRESETS[event as keyof typeof PRESETS];
	return presetPlaces(competitionSchema.parse(preset));
}

/** Follow the original entry through play-ins, groups and Swiss draws. */
export function bracketSeeds(
	season: RunningSeason,
	ref: StageRef,
	rows: readonly { team: string }[],
) {
	const { graph, outcomes } = season;
	const seats = fixedSeats(season, ref.competition);
	const entries = new Map<string, Map<string, Seed>>();
	function seeds(stage: StageRef): Map<string, Seed> {
		const key = stageKey(stage);
		const known = entries.get(key);
		if (known) return known;
		const result = new Map<string, Seed>();
		entries.set(key, result);
		const node = graph.nodes.get(key);
		if (!node) return result;
		const list = stageEntries(graph, node, outcomes);
		if (list.status !== "listed") return result;
		const fixed = seats.filter((seat) => seat.stage === stage.stage);
		type Entry = (typeof list.entries)[number];
		const seedOf = ({ team, source }: Entry) => {
			if (source.kind === "fixed") {
				const seat = fixed[source.position - 1];
				return seat && { league: seat.league, place: seat.place };
			}
			if (source.kind === "qualified") {
				const from = graph.nodes.get(stageKey(source.stage));
				const split = from?.stage.name?.split;
				return { league: source.league, place: source.place, split };
			}
			if (
				source.kind === "standing" &&
				graph.leagues.has(stage.competition) &&
				!graph.nodes.get(stageKey(source.stage))?.bracket
			) {
				return { place: source.rank };
			}
			return seeds(source.stage).get(team);
		};
		for (const entry of list.entries) {
			const seed = seedOf(entry);
			if (seed) result.set(entry.team, seed);
		}
		return result;
	}
	// A draw by pots lists all sibling groups together.
	const all = seeds(ref);
	return Object.fromEntries(
		rows.flatMap(({ team }) => {
			const seed = all.get(team);
			return seed ? [[team, seed]] : [];
		}),
	);
}
