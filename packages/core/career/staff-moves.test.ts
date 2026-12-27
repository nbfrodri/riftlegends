import {
	careerFacts,
	contentDatabase,
	type StaffPositions,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Fact, reread } from "./career.fixtures";
import type { Move } from "./history";
import { withRosterMoves } from "./rosters";
import { careerContent, saveCareer } from "./saved-career";
import { staffedCareer, staffPerson } from "./staff.fixtures";

// Plan 29, hiring, Q1 to Q3 (#1938): the staff follows its facts, as the
// players do since #1880. The posts have their own facts and saved positions.

const ANALYST = { role: "analyst" } as const;
const STAFF = [
	staffPerson("ana", "forge", { role: "headCoach" }),
	staffPerson("cy", "forge", ANALYST),
	staffPerson("di", "forge", ANALYST),
	staffPerson("ed", "forge", ANALYST),
	staffPerson("flo", "shoal", { role: "headCoach" }),
	staffPerson("gus", "shoal", { role: "psychologist" }),
	staffPerson("hal", "breakwater", { role: "headCoach" }),
];
const CLUBS = ["forge", "shoal", "breakwater"];

type Game = ReturnType<typeof staffedCareer>["game"];

const signed = (person: string, from: string | null, to: string) => ({
	type: "staff.signed",
	person,
	from,
	to,
	post: { role: "psychologist" },
	fee: 0,
	contract: { salary: 90_000, untilSeason: 2027, buyout: 120_000 },
});
const left = (
	type: "contract.expired" | "contract.released",
	staff: string,
	team: string,
) => ({ type, staff, team });

const database = (game: Game) => {
	const view = contentDatabase.parse(game.query("content.database", {}));
	if (!view.staff) throw new Error("no staff");
	return { ...view, staff: view.staff };
};
const clubOf = (game: Game, person: string) =>
	database(game).staff.members.find(({ id }) => id === person)?.team;
const postsOf = (game: Game, team: string) => {
	const posts = database(game).staff.positions[team];
	if (!posts) throw new Error(`no posts of ${team}`);
	return posts;
};
const holders = (posts: StaffPositions) =>
	[
		posts.headCoach,
		posts.assistantCoach,
		...posts.analysts,
		...Object.values(posts.positionalCoaches),
		posts.psychologist,
	].filter((id) => id !== undefined);

/** Saves the posts of `team` as a manager would, for a club of the AI. */
function savePosts(game: Game, team: string, posts: object) {
	const session = game.session();
	const { career } = session.state;
	if (!career) throw new Error("no career");
	const staffPositions = {
		...career.staffPositions,
		[team]: { analysts: [], positionalCoaches: {}, ...posts },
	};
	game.restore({
		...session,
		state: { ...session.state, career: { ...career, staffPositions } },
	});
}

describe("Q1 the staff follows its facts", () => {
	it("shows a signed person in the new club, whose posts count them", () => {
		const { game } = staffedCareer(STAFF);
		game.move(signed("gus", "shoal", "breakwater"));
		expect(clubOf(game, "gus")).toBe("breakwater");
		expect(postsOf(game, "breakwater").psychologist).toBe("gus");
		expect(postsOf(game, "shoal")).not.toHaveProperty("psychologist");
	});

	it("lets the user give a post to who arrived, and none to who left", () => {
		const { game } = staffedCareer(STAFF);
		game.move(signed("gus", "shoal", "forge"), signed("ana", "forge", "shoal"));
		const post = { role: "assistantCoach" };
		const assign = (person: string) =>
			game.attempt("staff.assign", { team: "forge", post, person });
		expect(assign("ana")).toMatchObject({ error: { code: "wrong-action" } });
		expect(assign("gus")).toMatchObject({ ok: true });
		expect(postsOf(game, "forge").assistantCoach).toBe("gus");
	});

	it("changes nothing but the staff, and nothing at all without its moves", () => {
		const { game } = staffedCareer(STAFF);
		const before = game.session().state;
		const views = () => {
			const { staff: _, ...rest } = game.query("content.database", {});
			return JSON.stringify([rest, game.query("series.options", {})]);
		};
		const initial = views();
		const staff = JSON.stringify(database(game).staff);
		const [fact] = game.send("staff.assign", {
			team: "forge",
			post: { role: "headCoach" },
			person: "cy",
		});
		const assigned = game.session().state.career;
		game.move(fact as Fact);
		expect(game.session().state.career).toBe(assigned);
		game.restore({ ...game.session(), state: before });
		game.move({
			type: "contract.expired",
			player: "forge-top",
			team: "forge",
		});
		expect(JSON.stringify(database(game).staff)).toBe(staff);
		game.restore({ ...game.session(), state: before });
		game.move(signed("gus", "shoal", "forge"));
		expect(views()).toBe(initial);
		expect(careerContent(game.session().state)).toBe(careerContent(before));
		expect(saveCareer(game.session().state)).toEqual(saveCareer(before));
	});

	it("has its fact in the career's catalogue", () => {
		const fact = { ...signed("gus", null, "forge"), position: 9 };
		expect(careerFacts.schema.parse(fact)).toEqual(fact);
		const { contract: _, ...unpaid } = fact;
		for (const bad of [unpaid, { ...fact, fee: -1 }, { ...fact, to: null }])
			expect(careerFacts.schema.safeParse(bad).success).toBe(false);
	});
});

describe("Q2 free staff", () => {
	it.each(["contract.expired", "contract.released"] as const)(
		"%s leaves the person without a club or a post",
		(type) => {
			const { game } = staffedCareer(STAFF);
			game.move(left(type, "gus", "shoal"));
			expect(clubOf(game, "gus")).toBeNull();
			for (const posts of Object.values(database(game).staff.positions))
				expect(holders(posts)).not.toContain("gus");
		},
	);

	it("signs for another club the day they become free", () => {
		const { game } = staffedCareer(STAFF);
		game.move(
			left("contract.expired", "gus", "shoal"),
			signed("gus", null, "breakwater"),
		);
		expect(clubOf(game, "gus")).toBe("breakwater");
		expect(postsOf(game, "breakwater").psychologist).toBe("gus");
	});
});

describe("Q3 one post, in one's own club", () => {
	it("moves the other two analysts up when the first leaves", () => {
		const { game } = staffedCareer(STAFF);
		const cy = signed("cy", "forge", "shoal");
		const analysts = ["di", "ed"];
		const initial = game.session();
		game.move(cy);
		expect(postsOf(game, "forge").analysts).toEqual(analysts);
		game.restore(initial);
		game.send("staff.assign", {
			team: "forge",
			post: { role: "headCoach" },
			person: null,
		});
		game.move(cy);
		expect(postsOf(game, "forge")).toEqual({ analysts, positionalCoaches: {} });
	});

	it("empties the saved post of an AI club, and leaves its other ones", () => {
		const { game } = staffedCareer(STAFF);
		savePosts(game, "shoal", { headCoach: "gus", psychologist: "flo" });
		game.move(left("contract.released", "gus", "shoal"));
		expect(postsOf(game, "shoal")).toEqual({
			analysts: [],
			positionalCoaches: {},
			psychologist: "flo",
		});
	});

	it("gives no saved post back to who leaves and returns, in one block or two", () => {
		const { game } = staffedCareer(STAFF);
		game.send("staff.assign", {
			team: "forge",
			post: { role: "psychologist" },
			person: "cy",
		});
		const initial = game.session();
		const leaves = left("contract.expired", "cy", "forge");
		const returns = signed("cy", null, "forge");
		for (const blocks of [[[leaves, returns]], [[leaves], [returns]]]) {
			game.restore(initial);
			for (const block of blocks) game.move(...block);
			expect(clubOf(game, "cy")).toBe("forge");
			expect(holders(postsOf(game, "forge"))).toEqual(["ana", "di", "ed"]);
		}
	});

	const person = fc.constantFrom(...STAFF.map(({ id }) => id));
	const post = fc.oneof(
		fc.record({
			role: fc.constantFrom("headCoach", "assistantCoach", "psychologist"),
		}),
		fc.record({ role: fc.constant("analyst"), slot: fc.nat(2) }),
		fc.record({
			role: fc.constant("positionalCoach"),
			position: fc.constantFrom("top", "mid"),
		}),
	);
	const step = fc.oneof(
		fc.record({
			kind: fc.constant("sign" as const),
			person,
			to: fc.constantFrom(...CLUBS),
		}),
		fc.record({
			kind: fc.constantFrom("contract.expired", "contract.released"),
			person,
		}),
		fc.record({
			kind: fc.constant("assign" as const),
			person: fc.option(person),
			post,
			swap: fc.boolean(),
		}),
	);

	/** The view's staff, unparsed: the examples above check its shape. */
	const staffOf = (game: Game) =>
		game.query("content.database", {}).staff as ReturnType<
			typeof database
		>["staff"];

	type Step = typeof step extends fc.Arbitrary<infer T> ? T : never;

	/** Takes `steps` from the start, with up to `size` moves a block. */
	function play(game: Game, steps: readonly Step[], size: number) {
		const clubs = new Map<string, string | null>(
			STAFF.map(({ id, team }) => [id, team]),
		);
		const moves: Move[] = [];
		let block: Fact[] = [];
		const close = () => {
			moves.push(...game.move(...block));
			block = [];
		};
		for (const taken of steps) {
			if (taken.kind === "assign") {
				close();
				const { kind: _, ...payload } = taken;
				const answer = game.attempt("staff.assign", {
					team: "forge",
					...payload,
				});
				if (payload.person && clubs.get(payload.person) !== "forge")
					expect(answer.ok).toBe(false);
				if (answer.ok) moves.push(...game.move(...(answer.facts as Fact[])));
				continue;
			}
			const from = clubs.get(taken.person) ?? null;
			const to = "to" in taken ? taken.to : null;
			// Nobody signs for their own club or leaves none.
			if (from === to) continue;
			clubs.set(taken.person, to);
			block.push(
				to === null
					? { type: taken.kind, staff: taken.person, team: from }
					: signed(taken.person, from, to),
			);
			if (block.length >= size) close();
		}
		close();
		return { clubs, moves, staff: staffOf(game) };
	}

	it("holds over any sequence of moves, in blocks of any size, reopened too", async () => {
		const { game } = staffedCareer(STAFF);
		// An AI club can also have its posts saved.
		savePosts(game, "shoal", { headCoach: "gus", analysts: ["flo"] });
		const initial = game.session();
		// A saved career keeps the content it started with, so one reading does.
		const opened = reread(initial.state);
		const steps = fc.array(step, { maxLength: 12 });
		await fc.assert(
			fc.property(steps, fc.integer({ min: 2, max: 4 }), (taken, size) => {
				game.restore(initial);
				const single = play(game, taken, 1);
				game.restore(initial);
				const { clubs, moves, staff } = play(game, taken, size);
				expect(staff).toEqual(single.staff);
				expect(staff.members.map(({ id, team }) => [id, team])).toEqual([
					...clubs,
				]);
				const held = Object.entries(staff.positions).flatMap(([team, posts]) =>
					holders(posts).map((id) => ({ id, team })),
				);
				for (const { id, team } of held) expect(clubs.get(id)).toBe(team);
				expect(new Set(held.map(({ id }) => id)).size).toBe(held.length);
				const session = game.session();
				const saved = session.state.career?.staffPositions;
				if (!opened.career || !saved) throw new Error("no career");
				const career = withRosterMoves(
					{ ...opened.career, staffPositions: saved },
					moves,
				);
				game.restore({ ...session, state: { ...opened, career } });
				expect(staffOf(game)).toEqual(staff);
			}),
		);
	});
});
