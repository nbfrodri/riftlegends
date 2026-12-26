import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	forge,
	player,
} from "./career.fixtures";

// #1595: the series of a closed season open as they did before it closed, also
// after the career is read back.

const { folder, host } = careerFolder();

interface Slot {
	readonly id: string;
	readonly status: string;
	readonly teams: readonly string[];
}

/** What the series screen asks for: the result and every game. */
function open(game: Client, series: string, season?: number) {
	const params = { series, ...(season !== undefined && { season }) };
	const summary = game.query("season.seriesSummary", params) as {
		lanes: unknown[];
	};
	return {
		summary,
		games: summary.lanes.map((_, i) =>
			game.query("season.matchView", { ...params, game: i + 1 }),
		),
	};
}

/** A career at the final stop of its first season, and a series of each kind. */
function finishedSeason() {
	const core = host({ league: 4 });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	const play = player(forge.team);
	while (play.step(game));
	const slots = game.query("competition.schedule", {}) as unknown as Slot[];
	const played = slots.filter(({ status }) => status === "played");
	const mine = played.find(({ teams }) => teams.includes(forge.team))?.id;
	const others = played.findLast(
		({ teams }) => !teams.includes(forge.team),
	)?.id;
	if (mine === undefined || others === undefined) throw new Error("no series");
	return { core, game, id, mine, others };
}

it("opens the series of a closed season as before it closed, also after reopening", () => {
	const { core, game, id, mine, others } = finishedSeason();
	const ids = [mine, others];
	const before = ids.map((series) => open(game, series));
	expect(ids.map((series) => open(game, series, 2026))).toEqual(before);

	game.send("career.nextSeason", {});
	// Without its year it is the new season's, which nobody played yet.
	expect(game.ask("season.seriesSummary", { series: mine })).toMatchObject({
		ok: false,
		error: { code: "unknown-series" },
	});
	expect(ids.map((series) => open(game, series, 2026))).toEqual(before);

	core.close();
	const reopened = client(host({ packaged: false }));
	reopened.send("career.load", { id });
	expect(ids.map((series) => open(reopened, series, 2026))).toEqual(before);
	for (const params of [
		{ series: mine, season: 2025 },
		{ series: "nope", season: 2026 },
	])
		for (const [kind, asked] of [
			["season.seriesSummary", params],
			["season.matchView", { ...params, game: 1 }],
		] as const)
			expect(reopened.ask(kind, asked)).toMatchObject({
				ok: false,
				error: { code: "unknown-series" },
			});
});

it("tells the result of a closed series of another simulation, not its games (#1302)", () => {
	const { core, game, id, others: series } = finishedSeason();
	const { summary } = open(game, series);
	game.send("career.nextSeason", {});
	core.close();
	const db = new DatabaseSync(join(folder(), `${id}.sqlite`));
	db.prepare(
		"UPDATE series SET record = json_set(record, '$.versions.sim', 1) WHERE id = ?",
	).run(`2026:${series}`);
	db.close();
	const reopened = client(host({ packaged: false }));
	reopened.send("career.load", { id });
	const params = { series, season: 2026 };
	expect(reopened.query("season.seriesSummary", params)).toEqual(summary);
	expect(
		reopened.ask("season.matchView", { ...params, game: 1 }),
	).toMatchObject({ ok: false, error: { code: "replay-unavailable" } });
});
