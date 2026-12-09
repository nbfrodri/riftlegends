import { useCallback, useState } from "react";
import { matchSpeed } from "../settings/match-speed";

/** Format and fearless mode of the series, from its `series.started` fact. */
export interface SeriesRules {
	format: "bo1" | "bo3" | "bo5";
	fearless: "hard" | "soft" | "off";
}

/** The last ban or pick the core accepted. */
export interface DraftLock {
	game: number;
	position: number;
	team: string;
	champion: string | null;
	action: "ban" | "pick";
}

/** A fact the core returned, as far as this hook reads it. */
interface Fact {
	type: string;
	position: number;
	[key: string]: unknown;
}

/** Series state the UI derives from the facts that come back with each command. */
export function useSeriesFacts() {
	const [timer, setTimer] = useState(false);
	const [rules, setRules] = useState<SeriesRules | null>(null);
	const [sideChoosers, setSideChoosers] = useState<Record<number, string>>({});
	const [firstPickers, setFirstPickers] = useState<Record<number, string>>({});
	const [lock, setLock] = useState<DraftLock | null>(null);
	// Each series starts at the speed in Settings; a change in the match lasts
	// for the rest of the series (plan 32, E3).
	const [speed, setSpeed] = useState(matchSpeed.get);

	const applyFacts = useCallback((facts: readonly Fact[]) => {
		for (const fact of facts) {
			if (
				fact.type === "side.chosen" &&
				fact.kind === "side" &&
				typeof fact.game === "number" &&
				typeof fact.team === "string"
			) {
				const { game, team } = fact;
				setSideChoosers((previous) => ({ ...previous, [game]: team }));
			}
			if (
				fact.type === "game.started" &&
				typeof fact.game === "number" &&
				typeof fact.first === "string"
			) {
				const { game, first } = fact;
				setFirstPickers((previous) => ({ ...previous, [game]: first }));
			}
			if (fact.type === "series.started") {
				setTimer(fact.timer === true);
				setSpeed(matchSpeed.get());
				setRules({
					format: fact.format as SeriesRules["format"],
					fearless: fact.fearless as SeriesRules["fearless"],
				});
			}
			if (
				(fact.type === "draft.banned" || fact.type === "draft.picked") &&
				typeof fact.game === "number" &&
				typeof fact.team === "string" &&
				(typeof fact.champion === "string" || fact.champion === null)
			) {
				setLock({
					game: fact.game,
					position: fact.position,
					team: fact.team,
					champion: fact.champion,
					action: fact.type === "draft.banned" ? "ban" : "pick",
				});
			}
		}
	}, []);

	return {
		timer,
		rules,
		sideChoosers,
		firstPickers,
		lock,
		speed,
		setSpeed,
		applyFacts,
	};
}
