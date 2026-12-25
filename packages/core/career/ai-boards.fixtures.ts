import type { RunningSeason } from "../competition/handlers";
import type { Fact } from "../server/dispatcher";
import type { Career } from "./career";
import { careerCore, forgeAt, playToTheEnd } from "./career.fixtures";
import { careerContent, saveCareer } from "./saved-career";
import type { SeriesRow } from "./saved-season";

export const scenarios = [
	"two moves",
	"disabled season",
	"late activation",
] as const;

/** Forge sacks its manager; "open vacancy" waits for the user's answer (#1761). */
export const vacancies = ["vacancy", "open vacancy"] as const;

/** The user leaves Forge after its first split, already resolved (#1761). */
export const departure = "departure";

/** Every board can sack and Forge's misses its only objective (#2045). */
export const badYear = "bad year";

/**
 * Gives `team` more fans than any season takes away, so it stays first in its
 * league and its board goes on asking for the final.
 */
export function keepFans(game: ReturnType<typeof careerCore>, team: string) {
	const session = game.session();
	const { career } = session.state;
	const own = career?.finances?.clubs.get(team);
	if (!career?.finances || !own) throw new Error(`${team} has no money`);
	const { income } = own.budget;
	const parts = { ...income.parts, fans: income.parts.fans * 10 };
	const clubs = new Map(career.finances.clubs).set(team, {
		...own,
		budget: { ...own.budget, income: { ...income, parts } },
	});
	game.restore({
		...session,
		state: {
			...session.state,
			career: { ...career, finances: { ...career.finances, clubs } },
		},
	});
}

/** `season` with a spring and a summer split, so boards ask for one more. */
export function inTwoSplits(season: RunningSeason): RunningSeason {
	const formats = structuredClone(season.formats);
	for (const league of formats)
		for (const stage of league.stages)
			stage.name = {
				split: stage.id === "regular" ? "spring" : "summer",
				stage: stage.id,
			};
	return { ...season, formats };
}

/** A career of Shoal's, its facts and the series rows of its closed seasons. */
function openCareer() {
	const game = careerCore({ fictional: forgeAt(0) });
	const facts: Fact[] = [];
	const archived: SeriesRow[] = [];
	const club = () => {
		const { career } = game.session().state;
		if (!career) throw new Error("no career");
		return career;
	};
	const change = (patch: Partial<Career>) => {
		const { state } = game.session();
		game.restore({
			...game.session(),
			state: { ...state, career: { ...club(), ...patch } },
		});
	};
	const send = (kind: string, payload: object) =>
		facts.push(...(game.send(kind, payload) as Fact[]));
	/** Plays the season with the user's club, to its end or its first stage's. */
	const play = (firstStage = false) =>
		facts.push(
			...(playToTheEnd(
				game,
				club().team,
				undefined,
				(played) =>
					firstStage &&
					played.some(({ type }) => type === "competition.stageFinished"),
			) as Fact[]),
		);
	const close = () => {
		const { state } = game.session();
		const year = club().season.season?.year;
		for (const row of saveCareer(state).series)
			archived.push({ ...row, id: `${year}:${row.id}` });
		send("career.nextSeason", {});
	};
	return { game, facts, archived, club, change, send, play, close };
}

/** The first season, the same in every scenario but for the option, by it. */
const firstSeasons = new Map<
	boolean,
	Pick<ReturnType<typeof openCareer>, "facts" | "archived"> & {
		readonly session: ReturnType<ReturnType<typeof careerCore>["session"]>;
	}
>();

/** A career that has closed its first season, which is played only once. */
export function secondSeason(sacking: boolean) {
	const career = openCareer();
	const { game, facts, archived } = career;
	const played = firstSeasons.get(sacking);
	if (played) {
		game.restore(played.session);
		facts.push(...played.facts);
		archived.push(...played.archived);
		return career;
	}
	career.send("career.create", {
		team: "shoal",
		content: "fictional",
		seed: 7,
		sacking,
	});
	if (!sacking) career.change({ sackingChosen: false });
	career.play();
	career.close();
	firstSeasons.set(sacking, {
		session: game.session(),
		facts: [...facts],
		archived: [...archived],
	});
	return career;
}

/** Forge misses its final. Two separate splits can trigger a grave failure. */
export function boardCareer(
	scenario:
		| (typeof scenarios | typeof vacancies)[number]
		| typeof departure
		| typeof badYear,
) {
	const vacancy = scenario === "vacancy" || scenario === "open vacancy";
	const moves = scenario === "two moves" || scenario === departure;
	const career = secondSeason(moves || vacancy || scenario === badYear);
	const { game, facts, archived, club, change, send, play, close } = career;
	const offer = (team: string, expires: number) => {
		const offerId = `offer-${team}`;
		change({ offers: [{ team, offerId, kind: "preseason", expires }] });
		return offerId;
	};
	const move = (team: string) =>
		send("career.acceptOffer", { offerId: offer(team, 20) });

	if (moves) move("forge");
	if (scenario === "open vacancy") offer("forge", 900);
	const twoSplits =
		scenario === "late activation" || scenario === departure || vacancy;
	if (twoSplits) {
		const season = club().season.season;
		if (!season) throw new Error("no season");
		change({ season: { ...club().season, season: inTwoSplits(season) } });
	}
	play(scenario === departure);
	if (!twoSplits) {
		// Else a second bad year may cost it the place its final is asked for.
		keepFans(game, "forge");
		close();
	}
	if (moves) move("breakwater");
	else if (!club().sacking) send("career.enableSacking", {});
	const { state } = game.session();
	const saved = saveCareer(state);
	return {
		game,
		facts,
		saved: {
			content: careerContent(state),
			state: saved.state,
			series: [...archived, ...saved.series],
		},
	};
}
