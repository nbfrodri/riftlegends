import type { RunningSeason } from "../competition/handlers";
import type { SeasonFinances } from "../finance/season-finances";
import type { Career } from "./career";
import type { careerCore } from "./career.fixtures";

export type Game = ReturnType<typeof careerCore>;

export function careerOf(game: Game) {
	const { career } = game.session().state;
	const season = career?.season.season;
	if (!career?.finances || !season) throw new Error("no career");
	return { career, season, finances: career.finances };
}
export const change = (game: Game, patch: Partial<Career>) => {
	const session = game.session();
	const career = { ...careerOf(game).career, ...patch };
	game.restore({ ...session, state: { ...session.state, career } });
};

/** `finances` with every place of each league turned around, this year. */
export function turned(season: RunningSeason, finances: SeasonFinances) {
	const seeds = [...season.graph.teams.values()].sort(
		(a, b) => a.rank - b.rank,
	);
	const parts = { result: 0, titles: 0, rivals: 0, squad: 0, balance: 0 };
	const clubs = new Map(finances.clubs);
	for (const league of season.graph.leagues) {
		const own = seeds.filter(({ competition }) => competition === league);
		const paid = own.map(
			({ id }) => finances.clubs.get(id)?.budget.income.parts.fans ?? 0,
		);
		own.forEach(({ id }, index) => {
			const club = clubs.get(id);
			if (!club) throw new Error(`no budget of ${id}`);
			const place = own.length - index;
			const { income } = club.budget;
			const fans = paid[place - 1] ?? 0;
			clubs.set(id, {
				...club,
				budget: {
					...club.budget,
					income: { ...income, parts: { ...income.parts, fans } },
					fans: { place, previousPlace: index + 1, parts },
				},
			});
		});
	}
	return { ...finances, clubs };
}
