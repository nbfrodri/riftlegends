import { draftAdvice } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { UNREADING_STAFF } from "../../../../packages/core/career/draft-advice.fixtures";
import { staffedContent } from "../../../../packages/core/career/staff.fixtures";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	forge,
	player,
} from "./career.fixtures";

// #1625: the staff reads the meta with the seed of the career, which only its
// facts tell once a second season has its own (plan 18, M21).

const { host } = careerFolder();

const ask = (game: Client) => draftAdvice.parse(game.query("draft.advice", {}));

/** Whether the user has a ban to do. */
const banning = (game: Client) => {
	const view = game.query("draft.view", {}) as {
		turn: { team: string; action: string } | null;
	} | null;
	return view?.turn?.team === "forge" && view.turn.action === "ban";
};

it("gives the same advice in the second season once the career is reopened", () => {
	const core = host({ fictional: staffedContent(UNREADING_STAFF) });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	const play = player("forge", 2);
	while (play.season() === 1 || !banning(game))
		if (!play.step(game)) throw new Error("the career ended");
	const advice = ask(game);
	expect(advice.options).toHaveLength(3);
	core.close();

	const back = client(host({ packaged: false }));
	expect(back.attempt("career.load", { id })).toMatchObject({ ok: true });
	expect(ask(back)).toEqual(advice);
});
