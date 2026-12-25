import { join } from "node:path";
import { type CareerFinances, contentDatabase } from "@rift-legends/contracts";
import { careerLibrary } from "@rift-legends/persistence";
import { expect, it } from "vitest";
import { forgeAt } from "../../../../packages/core/career/career.fixtures";
import { answersIn } from "../../../../packages/core/career/market.fixtures";
import { staffMarketContent } from "../../../../packages/core/career/staff-market.fixtures";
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

// Plan 29, hiring, E6 and M1 (#1941): the staff's market in a real SQLite
// file, closed and reopened by a core that has no packaged content.

const { host, folder } = careerFolder();
const exports = careerFolder();
const HEAD = { role: "headCoach" };
const staffOf = (game: Client) => {
	const { staff } = contentDatabase.parse(game.query("content.database", {}));
	if (!staff) throw new Error("no staff");
	return staff;
};
const stateIn = (id: string) => JSON.parse(saved(folder(), id).state[0].state);
const ask = (game: Client, terms: object) =>
	answersIn(game.send("staff.offer", { salary: 1, years: 2, ...terms })).at(-1)
		?.ask ?? 0;

it("hires, promotes, renews and sacks the same over a close", () => {
	const core = host({ fictional: staffMarketContent });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	// Head coach for a day, which their renewal has to remember (R2).
	const assistant = { team: "forge", person: "bo" };
	game.send("staff.assign", { ...assistant, post: HEAD });
	game.send("staff.assign", { ...assistant, post: { role: "assistantCoach" } });
	const offer = { staff: "flo", post: HEAD };
	const salary = ask(game, offer);
	core.close();
	expect(stateIn(id).market.negotiations).toMatchObject([
		{ staff: "flo", post: HEAD, status: "open", asks: { by: "staff" } },
	]);

	const twice = host({ packaged: false });
	const back = client(twice);
	expect(back.attempt("career.load", { id })).toMatchObject({ ok: true });
	expect(
		back.send("staff.offer", { ...offer, salary, years: 2 }),
	).toContainEqual(
		expect.objectContaining({ type: "staff.signed", person: "flo" }),
	);
	const renewal = ask(back, { staff: "bo" });
	back.send("staff.release", { staff: "ana" });
	const staff = staffOf(back);
	const { positions } = staff;
	expect(positions.forge).toMatchObject({ headCoach: "flo" });
	expect(positions.shoal).toMatchObject({ headCoach: "gus" });
	const finances = back.query("career.finances", {});
	twice.close();

	const last = client(host({ packaged: false }));
	expect(last.attempt("career.load", { id })).toMatchObject({ ok: true });
	expect(staffOf(last)).toEqual(staff);
	expect(last.query("career.finances", {})).toEqual(finances);
	expect(
		(finances as unknown as CareerFinances).wages.parts.staff,
	).toBeGreaterThan(0);
	// A known head coach's wage, though both closes came in between.
	expect(ask(last, { staff: "bo" })).toBe(renewal);
	expect(renewal).toBeGreaterThan(0);
});

const reopen = (id: string) => {
	const core = host({ packaged: false });
	const game = client(core);
	expect(game.attempt("career.load", { id })).toMatchObject({ ok: true });
	return { core, game };
};

it("refuses a fourth good offer, and the career still opens", () => {
	const core = host({ fictional: staffMarketContent });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	game.send("staff.release", { staff: "bo" });
	const offer = {
		staff: "bo",
		post: { role: "psychologist" },
		salary: 300_000,
		years: 2,
	};
	for (let round = 1; round <= 3; round++)
		expect(answersIn(game.send("staff.offer", offer))).toEqual([
			{ by: "staff", answer: "interested" },
		]);
	expect(game.attempt("staff.offer", offer)).toMatchObject({
		ok: false,
		error: { code: "negotiation-over" },
	});
	core.close();
	const { game: back } = reopen(id);
	expect(back.attempt("staff.offer", offer)).toMatchObject({
		error: { code: "negotiation-over" },
	});
});

it("remembers years and renewals into the next season, reopened or imported", async () => {
	// Players extended a year earn what they are worth (#1618): little here, so
	// that the wage cap leaves room for the staff.
	const { match, ...content } = forgeAt(0)();
	const { staff = [] } = staffMarketContent().match;
	const core = host({
		fictional: () => ({ ...content, match: { ...match, staff } }),
	});
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	/** The loyalty and the wage asked of an offer that is too low. */
	const answer = (from: Client, staff: string) => {
		const facts: Fact[] = from.send("staff.offer", {
			staff,
			salary: 1,
			years: 3,
		});
		const { components = [] } = facts[1] as unknown as {
			components?: { factor: string; points: number }[];
		};
		return {
			ask: answersIn(facts).at(-1)?.ask,
			loyalty: components.find(({ factor }) => factor === "loyalty")?.points,
		};
	};
	const flo = { staff: "flo", post: HEAD, years: 3 };
	game.send("staff.offer", { ...flo, salary: ask(game, flo) });
	// Head coach under the contract that the renewal ends.
	for (const post of [HEAD, { role: "assistantCoach" }])
		game.send("staff.assign", { team: "forge", person: "bo", post });
	const renewed = answer(game, "bo");
	expect(
		game.send("staff.offer", { staff: "bo", years: 3, salary: renewed.ask }),
	).toContainEqual(expect.objectContaining({ type: "contract.renewed" }));
	const { step, season } = player(forge.team, 2);
	while (season() === 1) step(game);
	const before = { flo: answer(game, "flo"), bo: answer(game, "bo") };
	expect(before.flo.loyalty).toBeGreaterThan(0);
	expect(before.bo.ask).toBeGreaterThan(0);
	core.close();
	await core.settled();

	const library = careerLibrary(folder());
	const file = join(exports.folder(), "staff.rlcareer");
	await library.export(id, file);
	await library.import("imported", file);
	for (const copy of [id, "imported"]) {
		const { core: again, game: back } = reopen(copy);
		expect({ flo: answer(back, "flo"), bo: answer(back, "bo") }).toEqual(
			before,
		);
		again.close();
	}
});
