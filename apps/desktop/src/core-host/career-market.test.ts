import { type CareerFinances, contentDatabase } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import {
	answersIn,
	marketContent,
} from "../../../../packages/core/career/market.fixtures";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	type Fact,
	forge,
	player,
	saved,
} from "./career.fixtures";

// Plan 17, N6 (#1617): the market of a career in a real SQLite file, closed
// and reopened by a core that has no packaged content.

const { host, folder } = careerFolder();
const SUB = "shoal-sub";

const stateIn = (id: string) =>
	JSON.parse(saved(folder(), id).state[0].state).market;
const teamIn = (game: Client) =>
	contentDatabase
		.parse(game.query("content.database", {}))
		.players.find(({ id }) => id === SUB)?.team;
const wagesOf = (game: Client) =>
	(game.query("career.finances", {}) as unknown as CareerFinances).wages.parts
		.players;

function reopen(id: string) {
	const core = host({ packaged: false });
	const game = client(core);
	expect(game.attempt("career.load", { id })).toMatchObject({ ok: true });
	return { core, game };
}

it("offers, negotiates over a close, signs, and keeps the player into the next season", () => {
	const core = host({ fictional: marketContent() });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	const wages = wagesOf(game);
	const terms = { player: SUB, fee: 0, salary: 20_000, years: 2 };
	const fee = answersIn(game.send("market.offer", terms)).at(-1)?.ask ?? 0;
	expect(fee).toBeGreaterThan(0);
	core.close();
	expect(stateIn(id).negotiations).toMatchObject([
		{ player: SUB, round: 1, status: "open", asks: { by: "club" } },
	]);

	const second = reopen(id);
	const asked = answersIn(second.game.send("market.offer", { ...terms, fee }));
	const salary = asked.at(-1)?.ask ?? 0;
	const facts = second.game.send("market.offer", { ...terms, fee, salary });
	expect(facts).toContainEqual(
		expect.objectContaining({ type: "market.transferred", player: SUB, fee }),
	);
	expect(wagesOf(second.game)).toBe(wages + salary);
	second.core.close();
	const kept = stateIn(id);
	expect(kept).toMatchObject({
		negotiations: [{ player: SUB, round: 3, status: "over" }],
		unsettled: [],
		joined: { [SUB]: 2026 },
	});

	const third = reopen(id);
	expect(teamIn(third.game)).toBe("forge");
	expect(wagesOf(third.game)).toBe(wages + salary);
	// Another club's price waits for the user when the season ends.
	third.game.send("market.offer", { ...terms, player: "breakwater-sub" });
	const { step, season } = player("forge", 2);
	let opening: Fact[] = [];
	while (season() === 1) opening = step(third.game) ?? [];
	expect(opening[0]).toMatchObject({ type: "season.created" });
	third.core.close();
	// What the players ask for in the preseason waits in the file (#1618).
	const requests = opening
		.filter(({ type }) => type === "player.requested")
		.map(({ player, kind, until }) => ({
			player,
			kind,
			window: 0,
			until,
			status: "open",
		}));
	expect(requests.length).toBeGreaterThan(0);
	expect(stateIn(id)).toEqual({ ...kept, negotiations: [], requests });

	const { game: last } = reopen(id);
	const [request] = requests;
	expect(
		last.send("market.answerRequest", {
			player: request?.player,
			answer: "reject",
		}),
	).toMatchObject([
		{ type: "player.requestResolved", kind: request?.kind, answer: "reject" },
	]);
	expect(teamIn(last)).toBe("forge");
	expect(last.query("team.profile", { team: "forge" }).players).toContainEqual(
		expect.objectContaining({ id: SUB }),
	);
	last.send("season.playDay", {
		day: last.query("season.overview", {}).day as number,
	});
});
