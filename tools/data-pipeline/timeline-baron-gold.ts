import type { RealProBarons } from "@rift-legends/contracts/real-pro-barons";
import { logit } from "./logit.ts";
import { baronSeconds } from "./timeline-baron-takes.ts";
import type { GameDigest, Team } from "./timelines.ts";

// What the pros' gold does to a baron away from a won fight or a lone kill
// (#2069): who takes it. The first and the later ones are apart: with the first
// out of the way, gold tells who takes the next one much more.

type Order = ReturnType<typeof baronSeconds>[number]["order"];

/** The gold `team` is ahead at the last five-minute mark by `second`, per 100 of what both have. */
export function leadOf({ gold5 }: GameDigest, team: Team, second: number) {
	const [blue, red] = gold5[
		Math.min(Math.floor(second / 300), gold5.length) - 1
	] ?? [0, 0];
	const lead = blue + red ? (100 * (blue - red)) / (blue + red) : 0;
	return team === 100 ? lead : -lead;
}

/** How the log odds of taking a quiet baron grow with the lead: a logistic slope with nothing for level gold, by whoever took it. */
function quietGold(takes: readonly { lead: number; won: boolean }[]) {
	const cases = takes.map(({ lead, won }) => ({ known: [lead], won }));
	return Math.round(10_000 * (logit(cases, 1)[0] ?? 0));
}

/** What the gold does to the barons of `games`: see the module. */
export function baronGold(games: readonly GameDigest[]): RealProBarons["gold"] {
	const quiet = games.flatMap((game) =>
		baronSeconds(game)
			.filter(({ fell }) => fell)
			.map(({ order, second }) => ({
				order,
				lead: leadOf(game, 100, second),
				won: takerOf(game, second) === 100,
			})),
	);
	const of = (order: Order) =>
		quietGold(quiet.filter((take) => take.order === order));
	return { quiet: { first: of("first"), later: of("later") } };
}

const takerOf = (game: GameDigest, second: number) =>
	game.objectives.find(([at, kind]) => kind === "baron" && at === second)?.[2];
