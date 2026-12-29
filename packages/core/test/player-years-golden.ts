import { careerCore } from "../career/career.fixtures";
import { careerOf } from "../career/market.fixtures";
import { developSquads } from "../career/player-years";
import { SIM_VERSION } from "../version";
import { assertGolden, type GoldenCase } from "./golden";

// The first preseason of the real players (plan 16, E11; #1432), one line for
// each who changed. It is worked out of the opening content, so no season is
// played for it.

const SEED = 9;

let career: ReturnType<typeof careerOf> | undefined;
function realCareer() {
	if (career) return career;
	const game = careerCore();
	game.send("career.create", { team: "Gen.G", content: "real", seed: SEED });
	career = careerOf(game);
	return career;
}

export const yearsGoldenCase: GoldenCase = {
	module: "player-years",
	seed: SEED,
	content: () => realCareer().versions.content,
	facts: () => {
		const opened = realCareer();
		const { season } = opened.season;
		if (!season) throw new Error("no season");
		const next = { ...season, year: season.year + 1 };
		const [fact] = developSquads(opened, next).facts;
		return (fact as unknown as { players: object[] }).players;
	},
};

/** Fails, naming the first player that differs, unlike the golden. */
export const assertYearsGolden = (players: readonly object[]) =>
	assertGolden("player-years", SEED, players, undefined, {
		sim: SIM_VERSION,
		content: realCareer().versions.content,
	});
