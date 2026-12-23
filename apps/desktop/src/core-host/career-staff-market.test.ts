import { type CareerFinances, contentDatabase } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { answersIn } from "../../../../packages/core/career/market.fixtures";
import { staffMarketContent } from "../../../../packages/core/career/staff-market.fixtures";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	forge,
	saved,
} from "./career.fixtures";

// Plan 29, hiring, E6 and M1 (#1941): the staff's market in a real SQLite
// file, closed and reopened by a core that has no packaged content.

const { host, folder } = careerFolder();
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
