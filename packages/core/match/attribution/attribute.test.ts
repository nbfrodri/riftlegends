import { ROLES, type Role } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import timelines from "../../content/real/timelines.json";
import { lazy } from "../../test/lazy";
import { matchSetup } from "../fixtures/setup";
import { createMatch } from "../state";
import { attribute, type Engagement } from "./attribute";
import { ASSIST_BASE, KILL_BASE } from "./weights";

const state = lazy(() => createMatch(matchSetup()));
const at = (kill: number, contest = 30, event = 0) => ({
	contest,
	event,
	kill,
});
const engagements: readonly Engagement[] = [
	{ kind: "duel", lane: "top" },
	{ kind: "duel", lane: "mid" },
	{ kind: "duo" },
	{ kind: "gank", lane: "top" },
	{ kind: "gank", lane: "mid" },
	{ kind: "gank", lane: "bot" },
	{ kind: "skirmish" },
	{ kind: "teamfight" },
];
const LOCAL: Record<string, readonly Role[]> = {
	top: ["jungle", "top"],
	mid: ["jungle", "mid"],
	bot: ["jungle", "bot", "support"],
};

describe("R1: who scores and who assists", () => {
	it("is the same for the same seed, game, minute, contest, event and kill", () => {
		const a = attribute(state(), "blue", { kind: "teamfight" }, at(2));
		expect(attribute(state(), "blue", { kind: "teamfight" }, at(2))).toEqual(a);
	});

	it("gives a duel to its laner with no assists", () => {
		for (const lane of ["top", "mid"] as const) {
			expect(
				attribute(state(), "red", { kind: "duel", lane }, at(0, 1)),
			).toEqual({
				killer: lane,
				assists: [],
			});
		}
	});

	it("keeps every author and assistant inside the roles of the engagement", () => {
		fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 2 ** 31 }),
				fc.constantFrom(...engagements),
				fc.integer({ min: 1, max: 60 }),
				fc.integer({ min: 0, max: 5 }),
				fc.constantFrom("blue", "red"),
				(seed, engagement, minute, kill, side) => {
					const s = { ...createMatch(matchSetup({ seed })), minute };
					const { killer, assists } = attribute(s, side, engagement, at(kill));
					expect(new Set(assists).size).toBe(assists.length);
					expect(assists).not.toContain(killer);
					const all = [killer, ...assists];
					if (engagement.kind === "gank") {
						for (const role of all)
							expect(LOCAL[engagement.lane]).toContain(role);
						// The jungler always takes part (#1396: a jungler's kill may
						// have no assistant, as 2.5 % of the pros' gank kills).
						expect(all).toContain("jungle");
						expect(assists.length).toBeLessThanOrEqual(2);
					}
					if (engagement.kind === "duo") {
						for (const role of all) expect(["bot", "support"]).toContain(role);
						expect(assists.length).toBeLessThanOrEqual(1);
					}
					// Fights draw how many assist from the pros' kills: none to four.
					expect(assists.length).toBeLessThanOrEqual(4);
				},
			),
		);
	});

	it("gives a duo kill to either the carry or the support, and mostly to the carry", () => {
		const authors = { bot: 0, support: 0 };
		for (let seed = 0; seed < 400; seed++) {
			const s = createMatch(matchSetup({ seed }));
			const { killer } = attribute(s, "blue", { kind: "duo" }, at(0, 3));
			authors[killer as "bot" | "support"]++;
		}
		expect(authors.bot + authors.support).toBe(400);
		expect(authors.bot).toBeGreaterThan(authors.support);
		expect(authors.support).toBeGreaterThan(0);
	});

	it("makes the support the rarest author and the most frequent assistant in team fights", () => {
		const kills = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<
			Role,
			number
		>;
		const assists = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<
			Role,
			number
		>;
		for (let seed = 0; seed < 600; seed++) {
			const s = createMatch(matchSetup({ seed }));
			for (let k = 0; k < 4; k++) {
				const r = attribute(s, "blue", { kind: "teamfight" }, at(k));
				kills[r.killer]++;
				for (const a of r.assists) assists[a]++;
			}
		}
		for (const role of ROLES.filter((r) => r !== "support")) {
			expect(kills.support).toBeLessThan(kills[role]);
			expect(assists.support).toBeGreaterThan(assists[role]);
		}
		expect(kills.bot).toBeGreaterThan(kills.top);
	});

	it("reads the weights of each side's own players", () => {
		const setup = matchSetup();
		const dull = createMatch({
			...setup,
			match: {
				...setup.match,
				players: setup.match.players.map((p) => ({
					...p,
					attributes: { ...p.attributes, mechanics: 0, positioning: 0 },
				})),
			},
		});
		for (const role of ROLES) {
			expect(dull.context.blue.attribution[role].kill).toBeLessThan(
				state().context.blue.attribution[role].kill,
			);
		}
	});
});

describe("authors by the pro killers' role (#1396)", () => {
	// E0's killers by role (`timelines.json`, `variety`), times each player's
	// own factor: his champion's kind and attributes, as before.
	const variety = timelines.variety;
	const own = (role: Role) =>
		state().context.blue.attribution[role].kill / KILL_BASE[role];
	const cases: readonly [string, Engagement, Readonly<Record<Role, number>>][] =
		[
			["hunt", { kind: "hunt" }, variety.single.from14Killers],
			["skirmish", { kind: "skirmish" }, variety.fightKillers],
			["teamfight", { kind: "teamfight" }, variety.fightKillers],
			[
				"top gank",
				{ kind: "gank", lane: "top" },
				variety.gankKillers["lane-top"],
			],
			[
				"mid gank",
				{ kind: "gank", lane: "mid" },
				variety.gankKillers["lane-mid"],
			],
			[
				"bot gank",
				{ kind: "gank", lane: "bot" },
				variety.gankKillers["lane-bot"],
			],
		];

	it.each(cases)(
		"a %s scores as the pros of that play",
		(_, engagement, pro) => {
			const tally: Record<Role, number> = {
				top: 0,
				jungle: 0,
				mid: 0,
				bot: 0,
				support: 0,
			};
			const kills = 20_000;
			for (let kill = 0; kill < kills; kill++)
				tally[attribute(state(), "blue", engagement, at(kill, 40)).killer]++;
			const local = ROLES.filter((role) => tally[role] > 0);
			const total = local.reduce((sum, role) => sum + pro[role] * own(role), 0);
			for (const role of local) {
				const share = (tally[role] * 100) / kills;
				const expected = (pro[role] * own(role) * 100) / total;
				expect(share, role).toBeGreaterThan(expected - 1);
				expect(share, role).toBeLessThan(expected + 1);
			}
		},
	);
});

describe("assistants by the pro assistants' role (#1396)", () => {
	// E0's assistants by role in hunts and fights (`timelines.json`,
	// `variety`), times each player's own factor (his champion's archetypes and
	// attributes). A kill with one assistant draws him from those weights among
	// the four who did not score it: within 1.5 points of that.
	const variety = timelines.variety;
	const own = (role: Role) =>
		state().context.blue.attribution[role].assist / ASSIST_BASE[role];
	const cases: readonly [string, Engagement, Readonly<Record<Role, number>>][] =
		[
			["hunt", { kind: "hunt" }, variety.single.from14Assists],
			["skirmish", { kind: "skirmish" }, variety.fightAssists],
		];

	it.each(cases)(
		"a %s is assisted as the pros' plays",
		(_, engagement, pro) => {
			const tally: Record<Role, number> = {
				top: 0,
				jungle: 0,
				mid: 0,
				bot: 0,
				support: 0,
			};
			const expected: Record<Role, number> = { ...tally };
			const weight = (role: Role) => pro[role] * own(role);
			let assists = 0;
			for (let kill = 0; kill < 40_000; kill++) {
				const drawn = attribute(state(), "blue", engagement, at(kill, 40));
				const [one] = drawn.assists;
				if (drawn.assists.length !== 1 || !one) continue;
				tally[one]++;
				assists++;
				const others = ROLES.filter((role) => role !== drawn.killer);
				const total = others.reduce((sum, role) => sum + weight(role), 0);
				for (const role of others) expected[role] += weight(role) / total;
			}
			for (const role of ROLES) {
				const share = (tally[role] * 100) / assists;
				const want = (expected[role] * 100) / assists;
				expect(share, role).toBeGreaterThan(want - 1.5);
				expect(share, role).toBeLessThan(want + 1.5);
			}
		},
	);
});

describe("how many assist, as in the pros' plays (#1396)", () => {
	// E0's kills of hunts and fights by number of assistants, none to four
	// (`timelines.json`, `variety.assistCounts`): with the four others up, the
	// shares match within 1.5 points.
	const counts = timelines.variety.assistCounts;
	const cases: readonly [string, Engagement, readonly number[]][] = [
		["hunt", { kind: "hunt" }, counts.hunt],
		["skirmish", { kind: "skirmish" }, counts.fight],
		["teamfight", { kind: "teamfight" }, counts.fight],
	];

	it.each(cases)("a %s", (_, engagement, pro) => {
		const tally = [0, 0, 0, 0, 0];
		const kills = 20_000;
		for (let kill = 0; kill < kills; kill++) {
			const { assists } = attribute(state(), "blue", engagement, at(kill, 40));
			tally[assists.length] = (tally[assists.length] ?? 0) + 1;
		}
		const total = pro.reduce((sum, n) => sum + n, 0);
		pro.forEach((n, many) => {
			const share = ((tally[many] ?? 0) * 100) / kills;
			const expected = (n * 100) / total;
			expect(share, `${many} assistants`).toBeGreaterThan(expected - 1.5);
			expect(share, `${many} assistants`).toBeLessThan(expected + 1.5);
		});
	});
});
