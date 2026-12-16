import {
	ROLES,
	type Role,
	type Side,
	type Spell,
} from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadRealContent } from "../content/real";
import summoners from "../content/real/summoners.json";
import { edge } from "./contests/edge";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { gameSecond, type PlayerState } from "./player-state";
import { upAt, weightsOf } from "./presence";
import type { Contest } from "./profile";
import { spellsIn, spellsOf } from "./spells";
import { createMatch, type Lane, type MatchState } from "./state";

// Parsed once, when the file loads, so no test pays for it within its
// limit (#1304).
const realContent = loadRealContent();

const MINUTE = 20;
const AT = gameSecond(MINUTE, 0);
const CONTESTS = ["lane", "jungle", "fight", "objective", "siege"] as const;
const base = createMatch(matchSetup());
const at20: MatchState = { ...base, minute: MINUTE };
const { rules, spellCooldowns } = at20.context;

/** `state` with `change` applied to the player of `role` of `side`. */
const player = (
	state: MatchState,
	side: Side,
	role: Role,
	change: (own: PlayerState) => Partial<PlayerState>,
): MatchState => ({
	...state,
	[side]: {
		...state[side],
		players: {
			...state[side].players,
			[role]: {
				...state[side].players[role],
				...change(state[side].players[role]),
			},
		},
	},
});

/** `state` with `role` of `side` carrying `pair`, both ready. */
const carrying = (
	state: MatchState,
	side: Side,
	role: Role,
	pair: readonly [Spell, Spell],
) =>
	player(state, side, role, () => ({
		spells: [
			{ id: pair[0], readyAt: 0 },
			{ id: pair[1], readyAt: 0 },
		],
	}));

/** `state` with the `index`-th spell of `role` of `side` back at `readyAt`. */
const cooling = (
	state: MatchState,
	side: Side,
	role: Role,
	index: 0 | 1,
	readyAt = AT + 60,
) =>
	player(state, side, role, (own) => ({
		spells: own.spells.map((spell, i) =>
			i === index ? { ...spell, readyAt } : spell,
		) as unknown as PlayerState["spells"],
	}));

/** `state` with every spell of `side` on cooldown. */
const allCooling = (state: MatchState, side: Side) =>
	ROLES.reduce(
		(s, role) => cooling(cooling(s, side, role, 0), side, role, 1),
		state,
	);

const inContest = (state: MatchState, contest: Contest, lane?: Lane, at = AT) =>
	spellsIn(
		state,
		contest,
		weightsOf(state.context.rules, contest, lane),
		upAt(state, at),
		at,
		lane,
	);

const resources = (list: readonly { role: Role; resource: string }[]) =>
	list.map(({ role, resource }) => `${role}-${resource}`);

describe("H1 · each player carries two spells by role and champion (#374)", () => {
	it("takes the role's pair unless the champion brings its own", () => {
		expect(spellsOf(rules, undefined, "top")).toEqual(rules.summoners.top);
		const champion = { spells: { mid: ["flash", "ignite"] as const } };
		expect(spellsOf(rules, champion, "mid")).toEqual(["flash", "ignite"]);
		expect(spellsOf(rules, champion, "top")).toEqual(rules.summoners.top);
	});

	it("starts the role pairs from the usual ones of the pro data, Smite only with the jungler", () => {
		for (const role of ROLES) {
			const pro = summoners.roleDefaults[role].spells.map((id) =>
				id.toLowerCase(),
			);
			expect(rules.summoners[role]).toEqual(pro);
			expect(rules.summoners[role].includes("smite")).toBe(role === "jungle");
		}
	});

	it("gives every fictional player the pair of his role, all ready", () => {
		for (const side of ["blue", "red"] as const) {
			for (const role of ROLES) {
				expect(base[side].players[role].spells).toEqual(
					rules.summoners[role].map((id) => ({ id, readyAt: 0 })),
				);
			}
		}
	});

	it("gives a real champion its usual pair in the role", () => {
		const { match } = realContent;
		const aphelios = match.champions.find(({ id }) => id === "Aphelios");
		expect(aphelios?.spells?.bot).toEqual(["flash", "ghost"]);
		expect(spellsOf(match.rules, aphelios, "bot")).toEqual(["flash", "ghost"]);
		for (const champion of match.champions) {
			const jungle = champion.spells?.jungle;
			if (jungle) expect(jungle).toContain("smite");
		}
	});
});

describe("H2 · cooldowns come from the game data (#374)", () => {
	it("are the CommunityDragon seconds of each spell", () => {
		for (const { id, cooldown } of summoners.spells) {
			expect(spellCooldowns[id.toLowerCase() as Spell]).toBe(cooldown);
		}
		expect(spellCooldowns.flash).toBe(300);
	});

	it("put a spell back exactly its cooldown after the second it was used, with no haste", () => {
		const spent = inContest(at20, "fight").spent.blue;
		const flash = spent.find(({ resource }) => resource === "flash");
		expect(flash?.readyAt).toBe(AT + 300);
	});
});

describe("H3 · a spell ready never makes its play worse for its side (#374)", () => {
	const spellArb = fc.constantFrom<Spell>(
		"flash",
		"teleport",
		"ignite",
		"exhaust",
		"heal",
		"barrier",
		"cleanse",
	);
	const pairArb = fc
		.tuple(spellArb, spellArb)
		.filter(([a, b]) => a !== b) as fc.Arbitrary<[Spell, Spell]>;
	const coolingArb = fc.array(
		fc.tuple(
			fc.constantFrom<Side>("blue", "red"),
			fc.constantFrom(...ROLES),
			fc.constantFrom<0 | 1>(0, 1),
		),
		{ maxLength: 10 },
	);

	it("holds for every contest, lane, pairs and cooldowns, and mirrors with the sides", () => {
		fc.assert(
			fc.property(
				fc.constantFrom(...CONTESTS),
				fc.constantFrom<Lane>("top", "mid", "bot"),
				fc.constantFrom(...ROLES),
				pairArb,
				coolingArb,
				fc.constantFrom<0 | 1>(0, 1),
				(contest, lane, role, pair, cooled, index) => {
					let start = carrying(at20, "blue", role, pair);
					for (const [side, r, i] of cooled) start = cooling(start, side, r, i);
					start = cooling(start, "blue", role, index);
					const ready = cooling(start, "blue", role, index, 0);
					const chance = (state: MatchState) =>
						edge(state, contest, {}, lane, AT).blue;
					expect(chance(ready)).toBeGreaterThanOrEqual(chance(start));
				},
			),
		);
	});

	it("adds nothing where the spell does not help: a siege, or Teleport in a lane", () => {
		expect(inContest(at20, "siege").causes).toEqual([]);
		const lane = inContest(cooling(at20, "red", "top", 1), "lane", "top");
		expect(lane.causes).toEqual([]);
		expect(lane.spent).toEqual({ blue: [], red: [] });
	});

	it("is worth more against the traits it answers: Exhaust against dive and engage, Cleanse against two kinds of hard CC", () => {
		// Shoal's jungler and mid dive; its other players neither dive nor
		// engage, and only its support has hard CC, of one kind.
		const answered = (spell: Spell, rivalsDown: readonly Role[]) => {
			let state = carrying(at20, "blue", "support", [spell, "flash"]);
			for (const role of rivalsDown) {
				state = player(state, "red", role, () => ({ respawnAt: AT + 30 }));
			}
			return (
				inContest(state, "fight").causes.find(({ key }) => key === spell)
					?.points ?? 0
			);
		};
		const { boost } = rules.cooldowns.spells;
		const plain = answered("exhaust", ["jungle", "mid"]);
		expect(plain).toBeGreaterThan(0);
		expect(answered("exhaust", [])).toBe((plain * boost) / 100);
		expect(answered("cleanse", [])).toBe(
			(answered("cleanse", ["jungle", "mid"]) * boost) / 100,
		);
	});
});

describe("H4 · each spell counts where it helps and is spent, win or lose (#374)", () => {
	it("spends in a fight the spells for fights of every player up, on both sides", () => {
		const { spent } = inContest(at20, "fight");
		const expected = (side: Side) =>
			ROLES.flatMap((role) =>
				at20[side].players[role].spells
					.filter(({ id }) => id !== "smite")
					.map(({ id }) => `${role}-${id}`),
			);
		expect(resources(spent.blue)).toEqual(expected("blue"));
		expect(resources(spent.red)).toEqual(expected("red"));
	});

	it("counts in a gank the Flash of the lane it hits only", () => {
		const { spent } = inContest(at20, "jungle", "mid");
		expect(resources(spent.blue)).toEqual(["mid-flash"]);
		const bot = inContest(at20, "jungle", "bot");
		expect(resources(bot.spent.red)).toEqual(["bot-flash", "support-flash"]);
	});

	it("counts Ignite in a lane and in a gank, Teleport in an objective", () => {
		const ignite = carrying(at20, "blue", "mid", ["flash", "ignite"]);
		expect(resources(inContest(ignite, "lane", "mid").spent.blue)).toEqual([
			"mid-ignite",
		]);
		expect(resources(inContest(ignite, "jungle", "mid").spent.blue)).toEqual([
			"mid-flash",
			"mid-ignite",
		]);
		expect(resources(inContest(at20, "objective").spent.blue)).toEqual([
			"top-teleport",
			"mid-teleport",
		]);
	});

	it("leaves out the dead and lists who took part with the spell on cooldown", () => {
		const state = player(
			cooling(at20, "blue", "mid", 0),
			"blue",
			"top",
			() => ({ respawnAt: AT + 30 }),
		);
		const fight = inContest(state, "fight");
		expect(resources(fight.spent.blue)).not.toContain("top-flash");
		expect(resources(fight.spent.blue)).not.toContain("mid-flash");
		expect(resources(fight.onCooldown.blue)).toEqual(["mid-flash"]);
	});

	it("gives the side with Flash in the gank the edge, as its cause", () => {
		const without = cooling(at20, "red", "mid", 0);
		const { causes } = inContest(without, "jungle", "mid");
		expect(causes).toEqual([
			{ key: "flash", points: expect.any(Number) as number },
		]);
		expect(causes[0]?.points).toBeGreaterThan(0);
		expect(edge(without, "jungle", {}, "mid", AT).blue).toBeGreaterThan(
			edge(at20, "jungle", {}, "mid", AT).blue,
		);
	});

	it("counts nothing once every spell of both sides is on cooldown", () => {
		const state = allCooling(allCooling(at20, "blue"), "red");
		for (const contest of CONTESTS) {
			expect(inContest(state, contest, "bot").spent).toEqual({
				blue: [],
				red: [],
			});
		}
	});
});

describe("H5 · Smite is always up with the jungler (#374)", () => {
	it("never counts, is never spent and is never on cooldown", () => {
		const { events } = playMatch(matchSetup(), MATCH_CONTESTS);
		for (const event of events) {
			for (const side of ["blue", "red"] as const) {
				for (const list of [event.spent?.[side], event.onCooldown?.[side]]) {
					expect(
						(list ?? []).some(({ resource }) => resource === "smite"),
					).toBe(false);
				}
			}
		}
	});
});

describe("C2 · a played game spends and recovers its spells (#374)", () => {
	const { state, events, snapshots } = playMatch(
		matchSetup({ seed: 7 }),
		MATCH_CONTESTS,
	);
	const when = (e: (typeof events)[number]) => gameSecond(e.minute, e.second);
	const spellsSpent = (e: (typeof events)[number], side: Side) =>
		(e.spent?.[side] ?? []).flatMap(({ role, resource, readyAt }) =>
			resource === "ult" ? [] : [{ role, resource, readyAt }],
		);

	it("spends Flash, and never a spell before it is back", () => {
		expect(
			events.some((e) =>
				spellsSpent(e, "blue").some(({ resource }) => resource === "flash"),
			),
		).toBe(true);
		const back = new Map<string, number>();
		for (const event of events) {
			for (const side of ["blue", "red"] as const) {
				for (const { role, resource, readyAt } of spellsSpent(event, side)) {
					const key = `${side}-${role}-${resource}`;
					expect(when(event)).toBeGreaterThanOrEqual(back.get(key) ?? 0);
					expect(readyAt).toBe(when(event) + spellCooldowns[resource]);
					back.set(key, readyAt);
				}
			}
		}
	});

	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	it("tells in each snapshot when every spell is back, from the facts alone", () => {
		const id = (side: Side, role: Role) => state.context[side].players[role];
		for (const snapshot of snapshots) {
			const last = new Map<string, number>();
			for (const event of events) {
				if (event.minute > snapshot.minute) continue;
				for (const side of ["blue", "red"] as const) {
					for (const { role, resource, readyAt } of spellsSpent(event, side)) {
						last.set(`${id(side, role)}-${resource}`, readyAt);
					}
				}
			}
			for (const p of snapshot.players) {
				expect(p.spells?.length).toBe(2);
				for (const spell of p.spells ?? []) {
					expect(spell.readyAt, `minute ${snapshot.minute}`).toBe(
						last.get(`${p.player}-${spell.id}`) ?? 0,
					);
				}
			}
		}
	});
});
