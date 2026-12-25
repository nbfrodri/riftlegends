import { careerOf, change, type MarketGame } from "./market.fixtures";

/** Changes the level of some players. */
export function setLevels(
	game: MarketGame,
	changed: Readonly<Record<string, number>>,
) {
	const { season } = careerOf(game);
	const roster = season.season?.content.roster;
	if (!season.season || !roster) throw new Error("no roster");
	const players = (roster.players ?? []).map((player) => ({
		...player,
		level: changed[player.id] ?? player.level,
	}));
	const content = { ...season.season.content, roster: { ...roster, players } };
	change(game, {
		season: { ...season, season: { ...season.season, content } },
	});
}

/** As if these players had started the career in a league that is not here. */
export function startAbroad(game: MarketGame, ...ids: string[]) {
	const { content } = careerOf(game);
	const players = content.content.players.map((player) =>
		ids.includes(player.id) ? { ...player, team: "nightjar" } : player,
	);
	change(game, {
		content: { ...content, content: { ...content.content, players } },
	});
}
