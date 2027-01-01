import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { proFights } from "../content/pro-fights";
import towers from "../content/real/pro-towers.json";
import { idiv } from "../math/int";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { killGold } from "./bounty";
import { edge } from "./contests/edge";
import { LATE_GOT } from "./contests/fight-rate";
import { FIGHT_CONTEST, fightChance } from "./contests/fights";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMinute } from "./loop";
import { fellInhibitor } from "./map-state";
import { gameSecond } from "./player-state";
import { createMatch, other } from "./state";

const ZONES = [
	"jungle-blue-top",
	"jungle-blue-bot",
	"jungle-red-top",
	"jungle-red-bot",
	"dragon-pit",
	"baron-pit",
];

it("starts fights from 2:00 and credits and pays both teams' kills (#1465)", () => {
	let fights = 0;
	let traded = 0;
	for (let seed = 0; seed < 16; seed++) {
		let state = createMatch(matchSetup({ seed }));
		const players = {
			blue: Object.values(state.context.blue.players),
			red: Object.values(state.context.red.players),
		};
		const { economy } = state.context.rules;
		for (let minute = 1; minute <= 26; minute++) {
			const next = playMinute(state, MATCH_CONTESTS);
			const credited = { blue: 0, red: 0 };
			for (const event of next.events) {
				const earned = { blue: 0, red: 0 };
				const kills = { blue: 0, red: 0 };
				for (const {
					killer,
					victim,
					assists,
					firstBlood,
					shutdown,
					levelGold = 0,
					discount = 0,
				} of event.kills) {
					const side: Side = players.blue.includes(killer) ? "blue" : "red";
					expect(players[side]).toContain(killer);
					expect(players[other(side)]).toContain(victim);
					for (const assist of assists) expect(players[side]).toContain(assist);
					kills[side]++;
					credited[side]++;
					earned[side] +=
						killGold([{ assists }], economy) +
						levelGold -
						discount +
						(assists.length > 0 ? idiv(levelGold, 2) - idiv(discount, 2) : 0) +
						(firstBlood?.killerGold ?? 0) +
						(firstBlood?.assistGold ?? 0) +
						(shutdown ?? 0);
				}
				if (event.kind !== "fight") continue;
				fights++;
				if (kills[other(event.side)] > 0) traded++;
				// Minute 3 holds 2:00: before it, nobody fights.
				expect(minute).toBeGreaterThanOrEqual(3);
				// A gank's trade can fight in its lane, before 14:00 (#1535).
				if (event.zone.startsWith("lane-"))
					expect(minute).toBeLessThanOrEqual(14);
				// A siege of the nexus fights at the base (#1951).
				else if (!event.zone.startsWith("base-"))
					expect(ZONES).toContain(event.zone);
				// Even fights happen, as with the pros (#1396): never fewer kills than the loser.
				expect(kills[event.side]).toBeGreaterThanOrEqual(
					kills[other(event.side)],
				);
				expect(new Set(event.kills.map((kill) => kill.victim)).size).toBe(
					event.kills.length,
				);
				expect(event.gold).toEqual(earned);
				expect(event.chance).toBeGreaterThan(0);
				expect(event.chance).toBeLessThan(10000);
				expect(event.causes.length).toBeGreaterThan(0);
				// A won fight no longer lends a siege bonus: the conversion window
				// (plan 08, #530) does what `fightPushAt` did, through the deaths.
				for (const offset of [1, 2]) {
					expect(
						edge(
							{ ...next.state, minute: minute + offset },
							"siege",
						).causes.some((cause) => cause.key === "fight"),
					).toBe(false);
				}
			}
			for (const side of ["blue", "red"] as const) {
				expect(next.state[side].kills - state[side].kills).toBe(credited[side]);
			}
			state = next.state;
		}
	}
	expect(fights).toBeGreaterThan(0);
	expect(traded).toBeGreaterThan(0);
});

it("faster teams start more fights in the same minutes", () => {
	const count = (tempo: "slow" | "fast") => {
		const setup = matchSetup();
		const match = {
			...setup.match,
			teams: setup.match.teams.map((team) => ({
				...team,
				strategy: { ...team.strategy, tempo },
			})),
		};
		let fights = 0;
		for (let seed = 0; seed < 24; seed++) {
			let state = { ...createMatch(matchSetup({ seed, match })), minute: 13 };
			for (let minute = 14; minute <= 26; minute++) {
				const next = playMinute(state, MATCH_CONTESTS);
				fights += next.events.filter((event) => event.kind === "fight").length;
				state = next.state;
			}
		}
		return fights;
	};
	expect(count("fast")).toBeGreaterThan(count("slow"));
});

it("#1227 · fight victims follow the pros' deaths by role: the jungler dies more than the ADC (8,000 seeds)", () => {
	const died = Object.fromEntries(ROLES.map((role) => [role, 0])) as Record<
		Role,
		number
	>;
	const base = { ...createMatch(matchSetup()), minute: 20 };
	const roleOf = new Map(
		(["blue", "red"] as const).flatMap((side) =>
			ROLES.map((role) => [base.context[side].players[role], role] as const),
		),
	);
	for (let seed = 0; seed < 8000; seed++) {
		// Victims draw from the game's seed, so each draw needs its own.
		const state = { ...base, context: { ...base.context, seed } };
		const rng = createRng(
			deriveSeed(seed, SCOPES.match, 1, 20, FIGHT_CONTEST.id),
		);
		for (const event of FIGHT_CONTEST.resolve(state, rng, 30))
			for (const { victim } of event.kills) {
				const role = roleOf.get(victim);
				if (role) died[role]++;
			}
	}
	const total = ROLES.reduce((sum, role) => sum + died[role], 0);
	expect(total).toBeGreaterThan(1000);
	// Pro deaths from 14:00: jungle 21.95 % and ADC 17.72 %; several victims of
	// one fight bring them closer (about 21 and 18 %). Drawn alike, both were 20.
	const share = (role: Role) => (died[role] / total) * 100;
	expect(share("jungle") - share("bot")).toBeGreaterThan(1.5);
});

it("a team short of players never loses fewer than the winner, also before 14:00", () => {
	// Red has only its mid up: a won fight takes at most one of red, and the
	// early score must not then take two of blue (review of #1475).
	const base = { ...createMatch(matchSetup()), minute: 12 };
	const down = Object.fromEntries(
		ROLES.map((role) => [
			role,
			role === "mid"
				? base.red.players[role]
				: { ...base.red.players[role], respawnAt: 9999 },
		]),
	) as typeof base.red.players;
	const short = { ...base, red: { ...base.red, players: down } };
	const blue = Object.values(short.context.blue.players);
	let fights = 0;
	// A fight is rare with four of red down: 20,000 draws give a hundred.
	for (let seed = 0; seed < 20_000; seed++) {
		const state = { ...short, context: { ...short.context, seed } };
		const rng = createRng(
			deriveSeed(seed, SCOPES.match, 1, 12, FIGHT_CONTEST.id),
		);
		for (const event of FIGHT_CONTEST.resolve(state, rng, 30)) {
			fights++;
			const byBlue = event.kills.filter((k) => blue.includes(k.killer)).length;
			const won = event.side === "blue" ? byBlue : event.kills.length - byBlue;
			expect(won).toBeGreaterThanOrEqual(event.kills.length - won);
		}
	}
	expect(fights).toBeGreaterThan(50);
});

// #2005: within each phase the pros fight more as the game goes, from 1.9
// fights each 10 minutes at 14:00 to 3.5 from 28:00.
it("from 14:00, fights start more often from 22:00 and from 28:00, as with the pros (#2005)", () => {
	const chance = (minute: number) =>
		fightChance(
			{ ...createMatch(matchSetup({ seed: 1 })), minute: minute + 1 },
			gameSecond(minute + 1, 30),
		);
	const starts = [14, 22, 28];
	starts.forEach((start, span) => {
		const next = starts[span + 1];
		// The same through the span, and more in the next.
		expect(chance((next ?? 40) - 1)).toBe(chance(start));
		if (next === undefined) return;
		const pro = (i: number) => {
			const [fights, seconds] = proFights.rate[i] ?? [0, 1];
			return fights / seconds;
		};
		const got = (LATE_GOT[span] ?? 1) / (LATE_GOT[span + 1] ?? 1);
		const rise = chance(next) / chance(start);
		expect(rise).toBeGreaterThan(1);
		expect(rise).toBeCloseTo((pro(span + 1) / pro(span)) * got, 2);
	});
});

// #1848: in the 30 s after an inhibitor falls with its defenders up, the
// pros fight 2.2 times as often as in the rest from 28:00
// (`pro-towers.json`, `inhibitorFights`, over `pro-fights.json`, `rate`).
it("from 25:00, fights come at the pros' rate after an inhibitor for 30 s after one falls (#1848)", () => {
	const state = { ...createMatch(matchSetup({ seed: 1 })), minute: 30 };
	const now = gameSecond(30, 20);
	const fell = (second: number) => ({
		...state,
		red: fellInhibitor(state.red, "top", second, second + 300),
	});
	const { fights, seconds } = towers.inhibitorFights;
	const [late, lateSeconds] = proFights.rate[2];
	const ratio = fights / seconds / (late / lateSeconds);
	const plain = fightChance(state, now);
	// Both rates are over what the simulation gets of each draw (#2005, #2027).
	expect(fightChance(fell(now - 10), now) / plain).toBeCloseTo(ratio, 2);
	expect(fightChance(fell(now - 30), now)).toBe(plain);
	// Before 25:00 the phase's rate holds.
	const early = { ...state, minute: 24 };
	const before = gameSecond(24, 20);
	expect(
		fightChance(
			{
				...early,
				red: fellInhibitor(early.red, "top", before - 10, before + 290),
			},
			before,
		),
	).toBe(fightChance(early, before));
});

// The pros' sample leaves out the inhibitors that fall before 25:00
// (`inhibitorFights` of `timeline-closing.ts`).
it("an inhibitor that falls before 25:00 does not raise the fights after it, not even from 25:00 (#1848)", () => {
	const state = { ...createMatch(matchSetup({ seed: 1 })), minute: 26 };
	const late = gameSecond(26, 0);
	const now = late + 5;
	const fell = (second: number) => ({
		...state,
		red: fellInhibitor(state.red, "top", second, second + 300),
	});
	const plain = fightChance(state, now);
	expect(fightChance(fell(late - 10), now)).toBe(plain);
	expect(fightChance(fell(late - 1), now)).toBe(plain);
	expect(fightChance(fell(late), now)).toBeGreaterThan(plain);
});
