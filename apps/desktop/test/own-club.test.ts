import { ROLES, type Role, type StaffRole } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { describe, expect, test } from "vitest";
import type { DatabasePlayer } from "../src/renderer/database/database-filters";
import { ownPlayers, ownStaff } from "../src/renderer/database/own-club";
import type { Member, Staff } from "../src/renderer/database/staff-table";

// Who of the user's club comes first to compare somebody with (#2252).

const player = (id: string, role: Role, team: string | null, level = 70) =>
	({ id, handle: id, role, team, level }) as DatabasePlayer;

const five = ROLES.map((role) => player(`my-${role}`, role, "mine"));
const lineup = ROLES.map((role) => ({ id: `my-${role}`, role }));
const rival = player("rival", "mid", "theirs");
const free = player("free", "mid", null);
const club = { id: "mine", lineup };
const found = (
	who: DatabasePlayer,
	bench: readonly DatabasePlayer[] = [],
	of: typeof club | undefined = club,
) =>
	ownPlayers(who, [rival, free, ...bench, ...five], of).map(
		({ player: { id }, starts }) => [id, starts],
	);

describe("the user's players in a position", () => {
	test("the starter, for somebody of another club or without one", () => {
		expect(found(rival)).toEqual([["my-mid", true]]);
		expect(found(free)).toEqual([["my-mid", true]]);
	});

	test("the substitutes come after the starter, best first", () => {
		const bench = [
			player("worse", "mid", "mine", 60),
			player("better", "mid", "mine", 90),
			player("other", "top", "mine", 95),
		];
		expect(found(rival, bench)).toEqual([
			["my-mid", true],
			["better", false],
			["worse", false],
		]);
	});

	test("the starter is who the lineup has there, also off position", () => {
		const swapped = {
			id: "mine",
			lineup: lineup.map(({ id, role }) => ({
				id: role === "mid" ? "my-top" : role === "top" ? "sub" : id,
				role,
			})),
		};
		const bench = [player("sub", "top", "mine")];
		expect(found(rival, bench, swapped)).toEqual([
			["my-top", true],
			["my-mid", false],
		]);
		// He plays another position, so he is not a substitute of his own.
		expect(found(player("them", "top", "theirs"), bench, swapped)).toEqual([
			["sub", true],
		]);
	});

	test("nobody with the position empty or without a club", () => {
		const noMid = {
			id: "mine",
			lineup: lineup.filter(({ role }) => role !== "mid"),
		};
		const others = five.filter(({ role }) => role !== "mid");
		expect(ownPlayers(rival, [rival, ...others], noMid)).toEqual([]);
		expect(ownPlayers(rival, [rival, ...five], undefined)).toEqual([]);
	});

	test("one of the club gets his mates of the position, never himself", () => {
		const sub = player("sub", "mid", "mine");
		const [starter] = five.filter(({ role }) => role === "mid");
		expect(found(starter as DatabasePlayer, [sub])).toEqual([["sub", false]]);
		expect(found(sub, [sub])).toEqual([["my-mid", true]]);
		expect(found(starter as DatabasePlayer)).toEqual([]);
	});
});

describe("the user's staff in a post", () => {
	const t = ((key: string) => key) as Translate;
	const member = (
		id: string,
		role: StaffRole,
		team: string | null,
		position?: Role,
	) =>
		({
			id,
			name: id,
			handle: id,
			team,
			knownRole: position ? { role, position } : { role },
		}) as Member;
	const mine = [
		member("head", "headCoach", "mine"),
		member("one", "analyst", "mine"),
		member("two", "analyst", "mine"),
		member("mids", "positionalCoach", "mine", "mid"),
		member("tops", "positionalCoach", "mine", "top"),
		member("spare", "headCoach", "mine"),
	];
	type Posts = Staff["positions"][string];
	const posts = {
		headCoach: "head",
		analysts: ["one", "two"],
		positionalCoaches: { mid: "mids", top: "tops" },
	} as unknown as Posts;
	const who = (
		of: Member,
		{
			wanted,
			own = posts,
			theirs,
		}: {
			wanted?: StaffRole;
			own?: Posts;
			theirs?: Posts;
		} = {},
	) =>
		ownStaff(
			of,
			[...mine, of],
			{ mine: own, ...(theirs && { theirs }) },
			{ club: "mine", wanted, t },
		).map(({ member: { id }, post }) => [id, post]);
	const analysts = [
		["one", "staff.role.analyst 1"],
		["two", "staff.role.analyst 2"],
	];

	test("who holds the post, not who is known for it", () => {
		expect(who(member("free", "headCoach", null))).toEqual([
			["head", "staff.role.headCoach"],
		]);
	});

	test("everyone, when several hold it", () => {
		expect(who(member("free", "analyst", null))).toEqual(analysts);
	});

	test("the post they hold in their club counts before their known role", () => {
		const theirs = {
			analysts: ["them"],
			positionalCoaches: {},
		} as unknown as Posts;
		expect(who(member("them", "headCoach", "theirs"), { theirs })).toEqual(
			analysts,
		);
	});

	test("the post they are looked at for counts before any other", () => {
		expect(
			who(member("free", "headCoach", null), { wanted: "analyst" }),
		).toEqual(analysts);
	});

	test("a coach of a position gets the one of the same position", () => {
		const theirs = member("free", "positionalCoach", null, "mid");
		const ofMid = [["mids", expect.stringContaining("market.role.mid")]];
		expect(who(theirs)).toEqual(ofMid);
		expect(who(theirs, { wanted: "positionalCoach" })).toEqual(ofMid);
	});

	test("two posts per person: both count, and nobody comes twice (#2223)", () => {
		const both = {
			headCoach: "head",
			analysts: ["head", "one"],
			positionalCoaches: {},
		} as unknown as Posts;
		const theirs = {
			headCoach: "them",
			analysts: ["them"],
			positionalCoaches: {},
		} as unknown as Posts;
		expect(
			who(member("them", "headCoach", "theirs"), { own: both, theirs }),
		).toEqual([
			["head", "staff.role.headCoach"],
			["one", "staff.role.analyst 2"],
		]);
	});

	test("nobody with the post empty or without a club", () => {
		expect(who(member("free", "psychologist", null))).toEqual([]);
		expect(
			ownStaff(
				member("free", "headCoach", null),
				mine,
				{ mine: posts },
				{ club: undefined, wanted: undefined, t },
			),
		).toEqual([]);
	});

	test("one of the club gets the others of the post, never themselves", () => {
		expect(who(mine[1] as Member)).toEqual([analysts[1]]);
		expect(who(mine[0] as Member)).toEqual([]);
	});
});
