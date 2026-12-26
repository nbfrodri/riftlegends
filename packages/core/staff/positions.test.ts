import {
	ROLES,
	STAFF_ATTRIBUTES,
	type StaffAttribute,
	type StaffId,
	type StaffMember,
	type StaffPositions,
	staffId,
	staffMember,
	staffPositions,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { positionLevel } from "./level";
import {
	aiPositions,
	assignPost,
	emptyPositions,
	type Post,
	type Promotion,
	postOf,
	promoteHeadCoach,
} from "./positions";

// Plan 29, P2–P5 and P8: who holds each position of a team. One person, one
// position; the quotas are the posts themselves; the AI fills them by known
// role and promotes when its head coach is missing. The command that stores
// them in the career is #1600.

const id = (name: string): StaffId => staffId.parse(name);

const HEAD_COACH: Post = { role: "headCoach" };
const ASSISTANT: Post = { role: "assistantCoach" };
const PSYCHOLOGIST: Post = { role: "psychologist" };
const analyst = (slot: 0 | 1 | 2): Post => ({ role: "analyst", slot });

const positions = (value: Partial<StaffPositions>): StaffPositions =>
	staffPositions.parse({ analysts: [], positionalCoaches: {}, ...value });

type KnownRole = StaffMember["knownRole"];

const member = (
	name: string,
	knownRole: KnownRole,
	values: Partial<Record<StaffAttribute, number>> = {},
): StaffMember =>
	staffMember.parse({
		id: name,
		team: "T1",
		name,
		knownRole,
		attributes: Object.fromEntries(
			STAFF_ATTRIBUTES.map((key) => [key, values[key] ?? 50]),
		),
		languages: ["en"],
	});

/** Head coach attributes all at `value`: its level is `value` (R3). */
const draftOf = (value: number) =>
	Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, value]));

describe("reassign (P2)", () => {
	it("moving the assistant to head coach leaves the assistant post empty", () => {
		const before = positions({ assistantCoach: id("ast") });
		const after = assignPost(before, {
			post: HEAD_COACH,
			person: id("ast"),
			swap: false,
		});
		expect(after).toEqual(positions({ headCoach: id("ast") }));
	});

	it("a swap moves both people in one step", () => {
		const before = positions({ headCoach: id("hc"), analysts: [id("an")] });
		const after = assignPost(before, {
			post: HEAD_COACH,
			person: id("an"),
			swap: true,
		});
		expect(after).toEqual(
			positions({ headCoach: id("an"), analysts: [id("hc")] }),
		);
	});

	it("without a swap the displaced holder is left without a post", () => {
		const before = positions({ headCoach: id("hc"), analysts: [id("an")] });
		const after = assignPost(before, {
			post: HEAD_COACH,
			person: id("an"),
			swap: false,
		});
		expect(after).toEqual(positions({ headCoach: id("an") }));
		expect(postOf(after, id("hc"))).toBeUndefined();
	});

	it("a swap with someone without a post leaves the displaced one without", () => {
		const before = positions({ headCoach: id("hc") });
		const after = assignPost(before, {
			post: HEAD_COACH,
			person: id("new"),
			swap: true,
		});
		expect(after).toEqual(positions({ headCoach: id("new") }));
	});

	it("swaps two analysts between their slots", () => {
		const before = positions({ analysts: [id("a"), id("b")] });
		const after = assignPost(before, {
			post: analyst(1),
			person: id("a"),
			swap: true,
		});
		expect(after.analysts).toEqual([id("b"), id("a")]);
	});
});

describe("empty a post (P3)", () => {
	it("«Vacío» takes the person out and leaves them without a post", () => {
		const before = positions({ headCoach: id("hc"), assistantCoach: id("a") });
		const after = assignPost(before, {
			post: HEAD_COACH,
			person: null,
			swap: false,
		});
		expect(after).toEqual(positions({ assistantCoach: id("a") }));
		expect(postOf(after, id("hc"))).toBeUndefined();
	});

	it("emptying an analyst slot closes the gap", () => {
		const before = positions({ analysts: [id("a"), id("b"), id("c")] });
		const after = assignPost(before, {
			post: analyst(0),
			person: null,
			swap: false,
		});
		expect(after.analysts).toEqual([id("b"), id("c")]);
	});

	it("emptying an empty post changes nothing", () => {
		const before = positions({ headCoach: id("hc") });
		expect(
			assignPost(before, { post: PSYCHOLOGIST, person: null, swap: false }),
		).toBe(before);
	});
});

describe("empty positions", () => {
	it("are new each time, so no caller changes the next ones", () => {
		const first = emptyPositions();
		first.analysts.push(id("a"));
		first.headCoach = id("hc");
		expect(emptyPositions()).toEqual({ analysts: [], positionalCoaches: {} });
	});
});

describe("one post per person (P4)", () => {
	it("assigning someone who holds another post empties that one", () => {
		const before = positions({
			psychologist: id("p"),
			positionalCoaches: { mid: id("m") },
		});
		const after = assignPost(before, {
			post: { role: "positionalCoach", position: "top" },
			person: id("m"),
			swap: false,
		});
		expect(after).toEqual(
			positions({ psychologist: id("p"), positionalCoaches: { top: id("m") } }),
		);
	});

	it("assigning someone to the post they hold changes nothing", () => {
		const before = positions({ headCoach: id("hc"), analysts: [id("a")] });
		for (const swap of [false, true]) {
			expect(
				assignPost(before, { post: HEAD_COACH, person: id("hc"), swap }),
			).toBe(before);
			expect(
				assignPost(before, { post: analyst(0), person: id("a"), swap }),
			).toBe(before);
		}
	});

	it("tells the post a person holds", () => {
		const state = positions({
			analysts: [id("a"), id("b")],
			positionalCoaches: { support: id("s") },
		});
		expect(postOf(state, id("b"))).toEqual(analyst(1));
		expect(postOf(state, id("s"))).toEqual({
			role: "positionalCoach",
			position: "support",
		});
		expect(postOf(state, id("nobody"))).toBeUndefined();
	});

	const people = ["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7"].map(id);
	const postArb: fc.Arbitrary<Post> = fc.oneof(
		fc.constantFrom<Post>(HEAD_COACH, ASSISTANT, PSYCHOLOGIST),
		fc.constantFrom<0 | 1 | 2>(0, 1, 2).map(analyst),
		fc
			.constantFrom(...ROLES)
			.map((position): Post => ({ role: "positionalCoach", position })),
	);
	const assignmentArb = fc.record({
		post: postArb,
		person: fc.option(fc.constantFrom(...people), { nil: null }),
		swap: fc.boolean(),
	});

	const holders = (state: StaffPositions) =>
		new Set(people.filter((person) => postOf(state, person)));

	it("no sequence of assignments puts anyone in two posts", async () => {
		await fc.assert(
			fc.property(fc.array(assignmentArb, { maxLength: 40 }), (steps) => {
				let state = emptyPositions();
				for (const step of steps) {
					const before = holders(state);
					state = assignPost(state, step);
					expect(staffPositions.safeParse(state).success).toBe(true);
					if (step.person === null) continue;
					// The person holds a post of the role asked for.
					const held = postOf(state, step.person);
					expect(held?.role).toBe(step.post.role);
					if (step.post.role === "positionalCoach")
						expect(held).toEqual(step.post);
					// Nobody but the one displaced loses a post.
					const after = holders(state);
					const lost = [...before].filter((person) => !after.has(person));
					expect(lost.length).toBeLessThanOrEqual(1);
				}
			}),
		);
	});
});

describe("quotas (P5)", () => {
	it("an analyst never makes a fourth: the third slot is replaced", () => {
		const before = positions({ analysts: [id("a"), id("b"), id("c")] });
		const after = assignPost(before, {
			post: analyst(2),
			person: id("d"),
			swap: false,
		});
		expect(after.analysts).toEqual([id("a"), id("b"), id("d")]);
	});

	it("a real team with six coaches: whoever does not fit has no post", () => {
		const staff = [
			member("hc", { role: "headCoach" }),
			member("hc2", { role: "headCoach" }),
			member("an1", { role: "analyst" }),
			member("an2", { role: "analyst" }),
			member("an3", { role: "analyst" }),
			member("an4", { role: "analyst" }),
		];
		const { positions: filled, promoted } = aiPositions(staff);
		expect(filled).toEqual(
			positions({
				headCoach: id("hc"),
				analysts: [id("an1"), id("an2"), id("an3")],
			}),
		);
		expect(promoted).toBeNull();
		expect(postOf(filled, id("hc2"))).toBeUndefined();
		expect(postOf(filled, id("an4"))).toBeUndefined();
	});

	it("one coach per position and one psychologist", () => {
		const staff = [
			member("top1", { role: "positionalCoach", position: "top" }),
			member("top2", { role: "positionalCoach", position: "top" }),
			member("mid", { role: "positionalCoach", position: "mid" }),
			member("psy1", { role: "psychologist" }),
			member("psy2", { role: "psychologist" }),
		];
		const { positions: filled } = aiPositions(staff);
		expect(filled).toEqual(
			positions({
				positionalCoaches: { top: id("top1"), mid: id("mid") },
				psychologist: id("psy1"),
			}),
		);
	});
});

describe("the AI fills by known role and promotes (P8)", () => {
	const knownRoleArb: fc.Arbitrary<KnownRole> = fc.oneof(
		fc
			.constantFrom("headCoach", "assistantCoach", "analyst", "psychologist")
			.map((role): KnownRole => ({ role })),
		fc
			.constantFrom(...ROLES)
			.map((position): KnownRole => ({ role: "positionalCoach", position })),
	);
	const staffArb = fc
		.array(fc.tuple(knownRoleArb, fc.integer({ min: 0, max: 100 })), {
			maxLength: 14,
		})
		.map((rows) =>
			rows.map(([role, value], index) =>
				member(`s${index}`, role, draftOf(value)),
			),
		);

	it("every post holds someone of its known role, but a promoted head coach", async () => {
		await fc.assert(
			fc.property(staffArb, (staff) => {
				const { positions: filled, promoted } = aiPositions(staff);
				expect(staffPositions.safeParse(filled).success).toBe(true);
				for (const person of staff) {
					const post = postOf(filled, person.id);
					if (!post || person.id === promoted?.person) continue;
					expect(post.role).toBe(person.knownRole.role);
				}
			}),
		);
	});

	const headCoachLevel = (person: StaffMember) =>
		positionLevel(person.attributes, "headCoach");

	it("promotes the best head coach level among the assistant and the analysts", async () => {
		await fc.assert(
			fc.property(staffArb, (staff) => {
				const { positions: filled, promoted } = aiPositions(staff);
				const left = staff.filter((person) => {
					const role = postOf(filled, person.id)?.role;
					return role === "assistantCoach" || role === "analyst";
				});
				if (!promoted) {
					// Nobody promoted: a head coach was known, or nobody could be.
					expect(filled.headCoach !== undefined || left.length === 0).toBe(
						true,
					);
					return;
				}
				const chosen = staff.find(({ id }) => id === promoted.person);
				if (!chosen) throw new Error("Promoted someone unknown");
				expect(filled.headCoach).toBe(chosen.id);
				for (const other of left)
					expect(headCoachLevel(chosen)).toBeGreaterThanOrEqual(
						headCoachLevel(other),
					);
			}),
		);
	});

	/** Free posts of a known role; the one a promotion left is not free. */
	const freePosts = (
		filled: StaffPositions,
		role: KnownRole,
		promotion: Promotion | null,
	): number => {
		const promoted = promotion?.from;
		const left =
			promoted &&
			promoted.role === role.role &&
			(promoted.role !== "positionalCoach" ||
				(role.role === "positionalCoach" &&
					promoted.position === role.position))
				? 1
				: 0;
		switch (role.role) {
			case "analyst":
				return 3 - filled.analysts.length - left;
			case "positionalCoach":
				return filled.positionalCoaches[role.position] ? 0 : 1 - left;
			default:
				return filled[role.role] === undefined ? 1 - left : 0;
		}
	};

	it("leaves nobody without a post while a post of their role is free", async () => {
		await fc.assert(
			fc.property(staffArb, (staff) => {
				const { positions: filled, promoted } = aiPositions(staff);
				for (const person of staff) {
					if (postOf(filled, person.id)) continue;
					expect(freePosts(filled, person.knownRole, promoted)).toBe(0);
				}
			}),
		);
	});

	it("keeps a known head coach and promotes nobody", () => {
		const staff = [
			member("ast", { role: "assistantCoach" }, draftOf(90)),
			member("hc", { role: "headCoach" }, draftOf(40)),
		];
		expect(aiPositions(staff)).toEqual({
			positions: positions({ headCoach: id("hc"), assistantCoach: id("ast") }),
			promoted: null,
		});
	});

	it("without a head coach, the best head coach level among the assistant and the analysts", () => {
		const staff = [
			member("ast", { role: "assistantCoach" }, draftOf(60)),
			member("an1", { role: "analyst" }, draftOf(70)),
			member("an2", { role: "analyst" }, draftOf(65)),
			member("psy", { role: "psychologist" }, draftOf(99)),
			member("top", { role: "positionalCoach", position: "top" }, draftOf(99)),
		];
		expect(aiPositions(staff)).toEqual({
			positions: positions({
				headCoach: id("an1"),
				assistantCoach: id("ast"),
				analysts: [id("an2")],
				positionalCoaches: { top: id("top") },
				psychologist: id("psy"),
			}),
			promoted: { person: id("an1"), from: analyst(0) },
		});
	});

	it("a tie goes to the one with more Experience", () => {
		// The same head coach level: more experience, less motivation.
		const staff = [
			member("ast", { role: "assistantCoach" }),
			member("an", { role: "analyst" }, { experience: 60, motivation: 40 }),
		];
		const { promoted } = aiPositions(staff);
		expect(promoted).toEqual({ person: id("an"), from: analyst(0) });
	});

	it("a full tie goes to the assistant, then the analysts in order", () => {
		const staff = [
			member("an1", { role: "analyst" }),
			member("an2", { role: "analyst" }),
			member("ast", { role: "assistantCoach" }),
		];
		expect(aiPositions(staff).promoted).toEqual({
			person: id("ast"),
			from: ASSISTANT,
		});
		const analysts = staff.slice(0, 2);
		expect(aiPositions(analysts).promoted).toEqual({
			person: id("an1"),
			from: analyst(0),
		});
	});

	it("with nobody to promote, the post stays empty", () => {
		const staff = [member("psy", { role: "psychologist" })];
		expect(aiPositions(staff)).toEqual({
			positions: positions({ psychologist: id("psy") }),
			promoted: null,
		});
		expect(aiPositions([])).toEqual({
			positions: emptyPositions(),
			promoted: null,
		});
	});

	it("promotes when a held head coach post becomes empty later", () => {
		const staff = [
			member("ast", { role: "assistantCoach" }, draftOf(55)),
			member("an", { role: "analyst" }, draftOf(50)),
		];
		const held = positions({ assistantCoach: id("ast"), analysts: [id("an")] });
		expect(promoteHeadCoach(held, staff)).toEqual({
			positions: positions({ headCoach: id("ast"), analysts: [id("an")] }),
			promoted: { person: id("ast"), from: ASSISTANT },
		});
		const full = positions({ headCoach: id("x"), assistantCoach: id("ast") });
		expect(promoteHeadCoach(full, staff)).toEqual({
			positions: full,
			promoted: null,
		});
	});

	it("ignores a holder the staff list does not know", () => {
		const held = positions({ assistantCoach: id("gone") });
		expect(promoteHeadCoach(held, [])).toEqual({
			positions: held,
			promoted: null,
		});
	});
});
