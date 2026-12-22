import { type AiContent, ROLES, type Role } from "@rift-legends/contracts";
import { int, weighted } from "../rng/helpers";
import { createRng } from "../rng/streams";
import type { Emitted } from "../server/dispatcher";
import { type MetaState, metaTiers } from "./power";
import type { Tier } from "./tiers";

// Games written by hand or drawn from the tiers of a patch, as the facts of
// their series: a patch reads nothing else.

type Champions = AiContent["champions"];
type Lineup = Readonly<Record<Role, string>>;

export const ban = (champion: string | null): Emitted => ({
	type: "draft.banned",
	game: 1,
	team: "blue",
	champion,
	timeout: false,
});

/** The end of a game: blue wins it. */
export const ended = (blue: Lineup, red: Lineup): Emitted => ({
	type: "match.ended",
	winner: "blue",
	players: [
		...ROLES.map((role) => ({ team: "blue", champion: blue[role] })),
		...ROLES.map((role) => ({ team: "red", champion: red[role] })),
	],
});

/**
 * How often each tier is picked or banned. An S+ ends in 47 % of the games on
 * average and an S in 28 %: less than among the pros, whose S+ reach 70 %.
 */
const DRAFTED: Readonly<Record<Tier, number>> = {
	"S+": 60,
	S: 30,
	A: 12,
	B: 4,
	C: 1,
	D: 0,
};

/**
 * `games` games between teams that read the true tiers, whose stronger
 * lineup wins more. It stands for the career that a patch will read.
 */
export function playedPatch(
	meta: MetaState,
	champions: Champions,
	seed: number,
	games: number,
): Emitted[] {
	const rng = createRng(seed);
	const tiers = metaTiers(meta, champions);
	const drafted = (rows: readonly (readonly [string, Tier])[]) => {
		const index = weighted(
			rng,
			rows.map(([, tier]) => DRAFTED[tier]),
		);
		return rows[index] as readonly [string, Tier];
	};
	const everyone = ROLES.flatMap((role) => [...tiers[role]]);
	return Array.from({ length: games }, () => {
		const gone = new Set<string>();
		const draft = (rows: readonly (readonly [string, Tier])[]) => {
			const choice = drafted(rows.filter(([id]) => !gone.has(id)));
			gone.add(choice[0]);
			return choice;
		};
		const bans = Array.from({ length: 10 }, () => ban(draft(everyone)[0]));
		const lineup = () => {
			let strength = 40;
			const picks = ROLES.map((role) => {
				const [id, tier] = draft([...tiers[role]]);
				strength += ["D", "C", "B", "A", "S", "S+"].indexOf(tier);
				return [role, id] as const;
			});
			return { strength, picks: Object.fromEntries(picks) as Lineup };
		};
		const [one, other] = [lineup(), lineup()];
		const firstWins =
			int(rng, 1, one.strength + other.strength) <= one.strength;
		return [
			...bans,
			firstWins ? ended(one.picks, other.picks) : ended(other.picks, one.picks),
		];
	}).flat();
}
