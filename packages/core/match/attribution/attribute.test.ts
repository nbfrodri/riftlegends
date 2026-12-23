import { ROLES, type Role } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import plays from "../../content/real/pro-plays.json";
import timelines from "../../content/real/timelines.json";
import { lazy } from "../../test/lazy";
import { matchSetup } from "../fixtures/setup";
import { createMatch } from "../state";
import { attribute, type Engagement } from "./attribute";
import { KILL_BASE } from "./weights";

const { weights: killerWeights } = timelines.kills;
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
// Since E6 (plan 45, D2, user 13-12) a gank can bring the lane's roamer as in
// the pros' gank sets: the mid to top and bot, the support to top and mid.
const LOCAL: Record<string, readonly Role[]> = {
	top: ["jungle", "top", "mid", "support"],
	mid: ["jungle", "mid", "support"],
	bot: ["jungle", "mid", "bot", "support"],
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
						expect(assists.length).toBeLessThanOrEqual(
							(LOCAL[engagement.lane]?.length ?? 0) - 1,
						);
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
	// E0's killers by role (`pro-plays.json`, `killers`), times each player's
	// own factor: his champion's kind and attributes, as before. Nobody has
	// kills here: each role has what the pros' leaves without them (#540).
	const { killers } = plays;
	const own = (role: Role) =>
		(state().context.blue.attribution[role].kill * killerWeights.roles[role]) /
		(1000 * KILL_BASE[role]);
	const cases: readonly [string, Engagement, Readonly<Record<Role, number>>][] =
		[
			["hunt", { kind: "hunt" }, killers.hunt],
			["skirmish", { kind: "skirmish" }, killers.fight],
			["teamfight", { kind: "teamfight" }, killers.fight],
			["top gank", { kind: "gank", lane: "top" }, killers.gank["lane-top"]],
			["mid gank", { kind: "gank", lane: "mid" }, killers.gank["lane-mid"]],
			["bot gank", { kind: "gank", lane: "bot" }, killers.gank["lane-bot"]],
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

describe("who already has kills takes more of the next ones (#540)", () => {
	const own = (role: Role) =>
		state().context.blue.attribution[role].kill / KILL_BASE[role];
	/** Blue's mid with `kills` so far; red's too, which must not matter. */
	const fed = (kills: number) => {
		const { blue, red } = state().context;
		const taken = new Map([
			[blue.players.mid, kills],
			[red.players.top, 9],
		]);
		return { ...state(), plays: { ...state().plays, kills: taken } };
	};

	it.each([1, 4, 7, 12])(
		"a mid with %i kills, by the pros' weights",
		(count) => {
			const pro = plays.killers.hunt;
			const weight = killerWeights.kills[count < 7 ? count : 7] ?? 0;
			const tally = Object.fromEntries(ROLES.map((role) => [role, 0]));
			const kills = 20_000;
			for (let kill = 0; kill < kills; kill++) {
				const { killer } = attribute(
					fed(count),
					"blue",
					{ kind: "hunt" },
					at(kill, 40),
				);
				tally[killer] = (tally[killer] ?? 0) + 1;
			}
			const expected = (role: Role) =>
				pro[role] *
				own(role) *
				killerWeights.roles[role] *
				(role === "mid" ? weight : 1000);
			const total = ROLES.reduce((sum, role) => sum + expected(role), 0);
			for (const role of ROLES) {
				const share = (tally[role] ?? 0) / kills;
				expect(share, role).toBeGreaterThan(expected(role) / total - 0.01);
				expect(share, role).toBeLessThan(expected(role) / total + 0.01);
			}
		},
	);

	it("counts in the bot lane's own kills, and leaves a duel to its laner", () => {
		const { bot, support } = state().context.blue.players;
		const adcKills = (kills: ReadonlyMap<string, number>) => {
			const s = { ...state(), plays: { ...state().plays, kills } };
			return Array.from(
				{ length: 4000 },
				(_, kill) => attribute(s, "blue", { kind: "duo" }, at(kill, 3)).killer,
			).filter((killer) => killer === "bot").length;
		};
		expect(adcKills(new Map([[support, 7]]))).toBeLessThan(
			adcKills(new Map([[bot, 7]])),
		);
		expect(
			attribute(fed(7), "blue", { kind: "duel", lane: "top" }, at(0, 1)).killer,
		).toBe("top");
	});
});

describe("assistants as a set the pros played (#1396)", () => {
	// E0's kills of hunts, fights and ganks where the killer's whole team could
	// assist, by the set of roles that assisted them and the killer's role
	// (`pro-plays.json`, `assistSets`: 16 counts, bit `i` is the
	// `i`-th of the other four roles). The sim draws a whole set and removes the
	// players who cannot help, so the sets it gives match the pros' sets with
	// those players removed, within four standard errors of the kills drawn.
	const sets = plays.assistSets;
	const keyOf = (assists: readonly Role[]) =>
		ROLES.filter((role) => assists.includes(role)).join("+") || "none";
	/** The pros' kills of `killer` by set, with the players outside `allowed` removed. */
	function projected(
		killer: Role,
		counts: readonly number[],
		allowed: readonly Role[],
	) {
		const others = ROLES.filter((role) => role !== killer);
		const out: Record<string, number> = {};
		counts.forEach((n, mask) => {
			const roles = others.filter(
				(role, bit) => (mask >> bit) % 2 === 1 && allowed.includes(role),
			);
			const key = keyOf(roles);
			out[key] = (out[key] ?? 0) + n;
		});
		return out;
	}

	function check(
		engagement: Engagement,
		pro: (killer: Role) => readonly number[],
		helpers: readonly Role[] = ROLES,
		local: readonly Role[] = ROLES,
	) {
		const seen: Record<string, Record<string, number>> = {};
		const kills: Record<string, number> = {};
		for (let kill = 0; kill < 40_000; kill++) {
			const drawn = attribute(
				state(),
				"blue",
				engagement,
				at(kill, 40),
				ROLES,
				helpers,
			);
			const mine = seen[drawn.killer] ?? {};
			seen[drawn.killer] = mine;
			const key = keyOf(drawn.assists);
			mine[key] = (mine[key] ?? 0) + 1;
			kills[drawn.killer] = (kills[drawn.killer] ?? 0) + 1;
		}
		for (const killer of ROLES) {
			const total = kills[killer] ?? 0;
			if (total < 2_000) continue;
			const want = projected(
				killer,
				pro(killer),
				helpers.filter((role) => role !== killer && local.includes(role)),
			);
			const sum = Object.values(want).reduce((acc, n) => acc + n, 0);
			for (const key of Object.keys(seen[killer] ?? {}))
				expect(key in want, `${killer}: ${key}`).toBe(true);
			for (const [key, n] of Object.entries(want)) {
				const share = ((seen[killer]?.[key] ?? 0) * 100) / total;
				const expected = (n * 100) / sum;
				// Four standard errors, squared to stay off the global Math.
				const variance = (expected * (100 - expected)) / total;
				expect(
					(share - expected) ** 2,
					`${killer}: ${key}`,
				).toBeLessThanOrEqual(16 * variance);
			}
		}
	}

	it("a hunt", () => check({ kind: "hunt" }, (killer) => sets.hunt[killer]));
	it("a skirmish", () =>
		check({ kind: "skirmish" }, (killer) => sets.fight[killer]));
	it("a teamfight", () =>
		check({ kind: "teamfight" }, (killer) => sets.fight[killer]));
	it("a teamfight with the support dead: the sets without him", () =>
		check(
			{ kind: "teamfight" },
			(killer) => sets.fight[killer],
			ROLES.filter((role) => role !== "support"),
		));
	it("a bot gank: the sets kept to the jungler, the bot lane and the roaming mid (E6)", () =>
		check(
			{ kind: "gank", lane: "bot" },
			(killer) => sets.gank["lane-bot"][killer],
			ROLES,
			LOCAL.bot,
		));
	it("a top gank: the sets kept to the jungler, the top and the roaming mid and support (E6)", () =>
		check(
			{ kind: "gank", lane: "top" },
			(killer) => sets.gank["lane-top"][killer],
			ROLES,
			LOCAL.top,
		));
	it("a mid gank: the sets kept to the jungler, the mid and the roaming support (E6)", () =>
		check(
			{ kind: "gank", lane: "mid" },
			(killer) => sets.gank["lane-mid"][killer],
			ROLES,
			LOCAL.mid,
		));
});
