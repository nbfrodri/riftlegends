import { quickDay } from "../competition/quick-season.fixtures";
import { careerCore, type Fact } from "./career.fixtures";
import {
	careerOf,
	change,
	type MarketGame,
	marketContent,
} from "./market.fixtures";
import { playYear } from "./market-years.fixtures";

// A short league whose players have every age, for their years (plan 16, §5).

/** Born from 1991 to 2010, in turn; the first of them, nobody knows when. */
const agedContent = () => {
	const set = marketContent()();
	return {
		...set,
		content: {
			...set.content,
			players: set.content.players.map((player, index) =>
				index === 0
					? player
					: { ...player, birthDate: `${1991 + (index % 20)}-06-15` },
			),
		},
	};
};

let closed:
	| { session: ReturnType<MarketGame["session"]>; facts: readonly Fact[] }
	| undefined;
/** Forge's first season on its final stop, without playing the games. */
export function firstYear() {
	const game = careerCore({ fictional: agedContent });
	if (!closed) {
		const created = game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 7,
		});
		const facts = [...created, ...playYear(game)];
		closed = { session: game.session(), facts };
	}
	game.restore(closed.session);
	return { ...game, played: closed.facts };
}

/**
 * The preseason of a career whose market never moved: its games have made-up
 * results and every contract goes on. Only the years change its players.
 */
export function stillPreseason() {
	const game = careerCore({ fictional: agedContent });
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const { season: session, contracts } = careerOf(game);
	if (!session.season) throw new Error("The career has no season");
	let { season } = session;
	for (let next = quickDay(season); next; next = quickDay(season))
		season = next.season;
	change(game, {
		season: { ...session, season },
		contracts: contracts.map((contract) => ({
			...contract,
			untilSeason: 2030,
		})),
	});
	const opened = game.send("career.nextSeason", {});
	return { ...game, opened };
}

export { careerOf };
