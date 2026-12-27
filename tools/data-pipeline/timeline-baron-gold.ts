import type { RealProBarons } from "@rift-legends/contracts/real-pro-barons";
import { logit } from "./logit.ts";
import { baronSeconds } from "./timeline-baron-takes.ts";
import type { GameDigest, Team } from "./timelines.ts";

// What the pros' gold does to a baron away from a won fight (#2069): how much
// more often it falls after a lone kill the more gold its side has, and who
// takes the one nobody was picked off for. The first and the later ones are
// apart: with the first out of the way, gold tells who takes the next one much
// more and whether they go for it after a kill much less.

type Second = ReturnType<typeof baronSeconds>[number] & {
	/** Lead of the side the second is told from, in points of 1 % of the gold of both. */
	lead: number;
};
type Order = Second["order"];
type Exposed = Pick<Second, "span" | "fell" | "lead">;

/** The gold `team` is ahead at the last five-minute mark by `second`, per 100 of what both have. */
export function leadOf({ gold5 }: GameDigest, team: Team, second: number) {
	const [blue, red] = gold5[
		Math.min(Math.floor(second / 300), gold5.length) - 1
	] ?? [0, 0];
	const lead = blue + red ? (100 * (blue - red)) / (blue + red) : 0;
	return team === 100 ? lead : -lead;
}

/** The slope of `gain`, whose first and second derivatives `step` gives, at its top. */
function top(step: (slope: number) => readonly [number, number]) {
	let slope = 0;
	for (let round = 0; round < 50; round++) {
		const [rise, bend] = step(slope);
		if (bend <= 0) break;
		slope += rise / bend;
	}
	return slope;
}

/**
 * How the rate of a baron after a lone kill grows with `lead`, over the rate of
 * its span: the slope the takes make likeliest (Poisson), with every span at
 * its own rate. `levelBp` is the rate with none over that of the span.
 */
export function rateByLead(seconds: readonly Exposed[]) {
	const spans = [...new Set(seconds.map(({ span }) => span))]
		.map((span) => seconds.filter((second) => second.span === span))
		.map((own) => ({ own, falls: own.filter(({ fell }) => fell) }))
		.filter(({ falls }) => falls.length > 0);
	/** Sums of the weight of each second, and of it by the lead and its square. */
	const weigh = (own: readonly Exposed[], slope: number) =>
		own.reduce(
			([all, first, second], { lead }) => {
				const weight = Math.exp(slope * lead);
				return [
					all + weight,
					first + weight * lead,
					second + weight * lead * lead,
				] as const;
			},
			[0, 0, 0] as readonly [number, number, number],
		);
	const slope = top((at) => {
		let rise = 0;
		let bend = 0;
		for (const { own, falls } of spans) {
			const [all, first, second] = weigh(own, at);
			const mean = first / all;
			rise += falls.reduce((sum, { lead }) => sum + lead - mean, 0);
			bend += falls.length * (second / all - mean * mean);
		}
		return [rise, bend];
	});
	const taken = spans.reduce((sum, { falls }) => sum + falls.length, 0);
	const even = spans.reduce(
		(sum, { own, falls }) =>
			sum + (falls.length * weigh(own, slope)[0]) / own.length,
		0,
	);
	return {
		levelBp: taken ? Math.round((10_000 * taken) / even) : 10_000,
		perPointBp: Math.round(10_000 * Math.exp(slope)),
	};
}

/** How the log odds of taking a quiet baron grow with the lead: a logistic slope with nothing for level gold, by whoever took it. */
function quietGold(takes: readonly { lead: number; won: boolean }[]) {
	const cases = takes.map(({ lead, won }) => ({ known: [lead], won }));
	return Math.round(10_000 * (logit(cases, 1)[0] ?? 0));
}

/** What the gold does to the barons of `games`: see the module. */
export function baronGold(games: readonly GameDigest[]): RealProBarons["gold"] {
	const picked: Second[] = [];
	const quiet: { order: Order; lead: number; won: boolean }[] = [];
	for (const game of games) {
		for (const at of baronSeconds(game)) {
			const lead = leadOf(game, at.picker ?? 100, at.second);
			if (at.picker) picked.push({ ...at, lead });
			else if (at.fell)
				quiet.push({
					order: at.order,
					lead,
					won: takerOf(game, at.second) === 100,
				});
		}
	}
	const pickedGold = (seconds: readonly Second[]) => {
		const { levelBp, perPointBp } = rateByLead(seconds);
		return { levelBp, perPercentBp: perPointBp };
	};
	const of = <T extends { order: Order }>(rows: readonly T[], order: Order) =>
		rows.filter((row) => row.order === order);
	return {
		picked: {
			first: pickedGold(of(picked, "first")),
			later: pickedGold(of(picked, "later")),
		},
		quiet: {
			first: quietGold(of(quiet, "first")),
			later: quietGold(of(quiet, "later")),
		},
	};
}

const takerOf = (game: GameDigest, second: number) =>
	game.objectives.find(([at, kind]) => kind === "baron" && at === second)?.[2];
