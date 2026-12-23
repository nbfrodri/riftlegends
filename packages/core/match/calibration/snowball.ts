import { gap, mean, rate } from "./band-math";
import type { Game } from "./bands";

// K74 (#1926): what a gold lead of minute 20 becomes, by the rule its pro
// values were measured with.

/** Total gold of the lead at minute 20: from the first, under the second. */
const LEAD = [3000, 5000] as const;

/**
 * Of the games with such a lead at minute 20: how many there are, the share
 * the team ahead wins, and the gold it adds to the lead by minute 25 in the
 * ones still going on.
 */
export function snowball(
	games: readonly (Pick<Game, "goldAt20" | "minutes" | "winner"> & {
		readonly pace: Pick<Game["pace"], "gold">;
	})[],
) {
	const leads = games.flatMap(({ goldAt20: { blue, red }, ...game }) => {
		const lead = gap(blue, red);
		return lead >= LEAD[0] && lead < LEAD[1]
			? [{ ...game, lead, sign: blue > red ? 1 : -1 }]
			: [];
	});
	const added = leads.flatMap(({ pace, minutes, lead, sign }) => {
		const later = pace.gold.find(({ minute }) => minute === 25);
		return later && minutes > 25
			? [(later.blue - later.red) * sign - lead]
			: [];
	});
	return {
		leads: leads.length,
		win: rate(leads, ({ winner, sign }) => (winner === "blue") === sign > 0),
		added: mean(added),
	};
}
