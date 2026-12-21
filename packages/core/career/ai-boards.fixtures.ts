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

/** Forge misses its final. Two separate splits can trigger a grave failure. */
export function boardCareer(
	scenario: (typeof scenarios | typeof vacancies)[number],
) {
	const vacancy = scenario === "vacancy" || scenario === "open vacancy";
	const game = careerCore({ fictional: forgeAt(0) });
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
	const facts = game.send("career.create", {
		team: "shoal",
		content: "fictional",
		seed: 7,
		sacking: scenario === "two moves" || vacancy,
	});
	const offer = (team: string, expires: number) => {
		const offerId = `offer-${team}`;
		change({ offers: [{ team, offerId, kind: "preseason", expires }] });
		return offerId;
	};
	const move = (team: string) => {
		const offerId = offer(team, 20);
		facts.push(...game.send("career.acceptOffer", { offerId }));
	};
	const archived: SeriesRow[] = [];
	function close() {
		const { state } = game.session();
		const year = club().season.season?.year;
		for (const row of saveCareer(state).series)
			archived.push({ ...row, id: `${year}:${row.id}` });
		facts.push(...game.send("career.nextSeason", {}));
	}

	if (!club().sacking) change({ sackingChosen: false });
	facts.push(...playToTheEnd(game, "shoal"));
	close();
	if (scenario === "two moves") move("forge");
	if (scenario === "open vacancy") offer("forge", 900);
	const twoSplits = scenario === "late activation" || vacancy;
	if (twoSplits) {
		const season = club().season.season;
		if (!season) throw new Error("no season");
		const formats = structuredClone(season.formats);
		for (const league of formats)
			for (const stage of league.stages)
				stage.name = {
					split: stage.id === "regular" ? "spring" : "summer",
					stage: stage.id,
				};
		change({ season: { ...club().season, season: { ...season, formats } } });
	}
	facts.push(...playToTheEnd(game, club().team));
	if (!twoSplits) close();
	if (scenario === "two moves") move("breakwater");
	else if (!club().sacking)
		facts.push(...game.send("career.enableSacking", {}));
	const { state } = game.session();
	const saved = saveCareer(state);
	return {
		game,
		facts: facts as Fact[],
		saved: {
			content: careerContent(state),
			state: saved.state,
			series: [...archived, ...saved.series],
		},
	};
}
