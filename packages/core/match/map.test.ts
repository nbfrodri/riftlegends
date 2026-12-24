import type { MatchEvent, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { fictionalContent } from "../ai/fixtures/content";
import { lazy } from "../test/lazy";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { PLATE_GOLD, PLATES } from "./map-state";

const SEEDS = 120;
const games = lazy(() =>
	Array.from({ length: SEEDS }, (_, seed) =>
		playMatch(matchSetup({ seed }), MATCH_CONTESTS),
	),
);
const { rules } = fictionalMatchContent;
/** Second of the game an event happens at. */
const secondOf = (e: MatchEvent) => (e.minute - 1) * 60 + e.second;
const other = (side: Side): Side => (side === "blue" ? "red" : "blue");
type Lane = "top" | "mid" | "bot";
const laneOf = (event: MatchEvent) => event.zone.slice(5) as Lane;

// Builds the shared games inside a test, so Stryker ties their coverage to it (#650); the
// tests below reuse them within the default limit.
it("plays the 120 sample games", () => {
	expect(games()).toHaveLength(SEEDS);
}, 60_000);

describe("M2 · a game ends when a nexus falls", () => {
	it("every game ends with one nexus, as its last event, well before minute 70", () => {
		for (const { state, events } of games()) {
			const nexus = events.filter((e) => e.kind === "nexus");
			expect(nexus).toHaveLength(1);
			expect(events.at(-1)).toBe(nexus[0]);
			expect(state.winner).toBe(nexus[0]?.side);
			expect(state.minute).toBe(nexus[0]?.minute);
			expect(state.minute).toBeLessThan(70);
		}
	});

	it("both sides win games", () => {
		const blue = games().filter((g) => g.state.winner === "blue").length;
		expect(blue).toBeGreaterThan(0);
		expect(blue).toBeLessThan(SEEDS);
	});
});

describe("M3 · map rules", () => {
	it("places each event in a zone that fits its kind", () => {
		const zones: Record<string, (e: MatchEvent) => string[]> = {
			grub: () => ["baron-pit"],
			dragon: () => ["dragon-pit"],
			elder: () => ["dragon-pit"],
			herald: () => ["baron-pit"],
			baron: () => ["baron-pit"],
			tower: (e) =>
				e.tier === 4
					? [`base-${other(e.side)}`]
					: ["lane-top", "lane-mid", "lane-bot"],
			inhibitor: () => ["lane-top", "lane-mid", "lane-bot"],
			nexus: (e) => [`base-${other(e.side)}`],
		};
		for (const { events } of games()) {
			for (const event of events) {
				const allowed = zones[event.kind];
				if (allowed) expect(allowed(event)).toContain(event.zone);
			}
		}
	});

	it("takes structures in order: towers, inhibitor, nexus towers, nexus", () => {
		for (const { events } of games()) {
			// Lost structures, by the side that owned them.
			const towers = {
				blue: { top: 0, mid: 0, bot: 0 },
				red: { top: 0, mid: 0, bot: 0 },
			};
			// Second of the game each fallen structure is back (#883, #904).
			const inhibitors = {
				blue: { top: 0, mid: 0, bot: 0 },
				red: { top: 0, mid: 0, bot: 0 },
			};
			const nexusTowers: Record<Side, number[]> = { blue: [], red: [] };
			const inhibitorDown = (owner: Side, at: number) =>
				Object.values(inhibitors[owner]).some((back) => back > at);
			const nexusDown = (owner: Side, at: number) =>
				nexusTowers[owner].filter((back) => back > at).length;
			for (const e of events) {
				const owner = other(e.side);
				const at = secondOf(e);
				if (e.kind === "tower" && e.tier !== 4) {
					const lane = laneOf(e);
					expect(e.tier).toBe(towers[owner][lane] + 1);
					towers[owner][lane] += 1;
				}
				if (e.kind === "inhibitor") {
					const lane = laneOf(e);
					expect(towers[owner][lane]).toBe(3);
					expect(inhibitors[owner][lane]).toBeLessThanOrEqual(at);
					inhibitors[owner][lane] = at + rules.inhibitorRespawn;
				}
				if (e.kind === "tower" && e.tier === 4) {
					expect(inhibitorDown(owner, at)).toBe(true);
					expect(nexusDown(owner, at)).toBeLessThan(2);
					nexusTowers[owner] = [
						...nexusTowers[owner].filter((back) => back > at),
						at + rules.nexusTowerRespawn,
					];
				}
				if (e.kind === "nexus") {
					expect(nexusDown(owner, at)).toBe(2);
					expect(inhibitorDown(owner, at)).toBe(true);
				}
			}
		}
	});

	it("rebuilds nexus towers three minutes after they fall, and nothing changes if the nexus falls first", () => {
		// Without the respawn (#883) a game plays as before: its draws stay put.
		const never = {
			...fictionalMatchContent,
			rules: { ...rules, nexusTowerRespawn: 60 * 600 },
		};
		let before = 0;
		let changed = 0;
		// A tower is rebuilt in one game out of thirty since the sieges follow
		// the pros' pace (#1951), so this reads twice the games.
		const more = Array.from({ length: SEEDS }, (_, i) =>
			playMatch(matchSetup({ seed: SEEDS + i }), MATCH_CONTESTS),
		);
		[...games(), ...more].forEach(({ events }, seed) => {
			const without = playMatch(
				matchSetup({ seed, match: never }),
				MATCH_CONTESTS,
			);
			const end = secondOf(events.at(-1) as MatchEvent);
			const rebuilt = events.some(
				(e) =>
					e.kind === "tower" &&
					e.tier === 4 &&
					secondOf(e) + rules.nexusTowerRespawn <= end,
			);
			if (rebuilt) {
				if (JSON.stringify(without.events) !== JSON.stringify(events))
					changed++;
				return;
			}
			before++;
			expect(without.events).toEqual(events);
		});
		expect(before).toBeGreaterThan(0);
		expect(changed).toBeGreaterThan(0);
	}, 60_000);

	it("O1–O3, O5 · each objective spawns, respawns and leaves at its exact second (#904, #905)", () => {
		const { objectives } = rules;
		for (const { events } of games()) {
			const last: Record<string, number> = {};
			const dragons = { blue: 0, red: 0 };
			let heralds = 0;
			for (const e of events) {
				const at = secondOf(e);
				if (e.kind === "grub") {
					expect(at).toBeGreaterThanOrEqual(objectives.grub.first);
					expect(at).toBeLessThan(objectives.grub.despawn);
				}
				if (e.kind === "herald") {
					heralds++;
					expect(at).toBeGreaterThanOrEqual(objectives.herald.first);
					expect(at).toBeLessThan(objectives.herald.despawn);
				}
				if (e.kind !== "dragon" && e.kind !== "baron" && e.kind !== "elder") {
					continue;
				}
				const previous = last[e.kind];
				if (e.kind === "elder") {
					// Six minutes after the soul, then after each elder (#905).
					expect(previous).toBeDefined();
					expect(at).toBeGreaterThanOrEqual(
						(previous ?? 0) + objectives.elder.respawn,
					);
				} else {
					const timer = objectives[e.kind];
					expect(at).toBeGreaterThanOrEqual(
						previous === undefined ? timer.first : previous + timer.respawn,
					);
				}
				last[e.kind] = at;
				if (e.kind === "dragon") {
					expect(dragons.blue < 4 && dragons.red < 4).toBe(true);
					dragons[e.side] += 1;
					if (dragons[e.side] === 4) last.elder = at;
				}
			}
			expect(heralds).toBeLessThanOrEqual(1);
		}
	});

	it("pays each structure and objective to the side that takes it", () => {
		const { economy } = rules;
		// The killer's part and the global one of the five (#893).
		const pit = (kind: "dragon" | "herald" | "baron" | "elder") =>
			economy[kind].killer + 5 * economy[kind].each;
		for (const { events } of games()) {
			// Seconds each side's nexus towers fell at: one back pays the bounty
			// of a nexus turret when it falls again (#904).
			const fell: Record<Side, number[]> = { blue: [], red: [] };
			for (const e of events) {
				const pay: Record<string, number> = {
					tower: economy.tower,
					inhibitor: economy.inhibitor,
					dragon: pit("dragon"),
					herald: pit("herald"),
					baron: pit("baron"),
					elder: pit("elder"),
				};
				const amount = pay[e.kind];
				if (amount === undefined) continue;
				if (e.kind === "tower" && e.tier === 4) {
					const owner = other(e.side);
					const at = secondOf(e);
					const back = fell[owner].some(
						(second) => second + rules.nexusTowerRespawn <= at,
					);
					if (e.gold[e.side] === economy.rebuiltNexusTower)
						expect(back).toBe(true);
					else expect(e.gold[e.side]).toBe(economy.tower);
					fell[owner].push(at);
				} else if (e.kind === "tower") {
					// A lane tower pays what its plates did not (plan 45, E3).
					const taken = PLATES - (e.plates?.[e.side] ?? 0);
					expect(e.gold[e.side]).toBe(
						amount - taken * PLATE_GOLD + (e.firstTower ?? 0),
					);
				} else expect(e.gold[e.side]).toBe(amount);
				expect(e.gold[other(e.side)]).toBe(0);
			}
		}
	});
});
describe("kills go to the killer's side", () => {
	it("even in fights where both sides score", () => {
		const roster = (team: string) =>
			new Set(
				fictionalContent.players
					.filter((p) => p.team === team)
					.map((p) => p.id),
			);
		const blue = roster("forge");
		let mutual = 0;
		for (const { state, events } of games()) {
			const kills = events.flatMap((e) => e.kills);
			if (
				events.some((e) =>
					e.kills.some((k) => blue.has(k.killer) !== (e.side === "blue")),
				)
			)
				mutual++;
			expect(state.blue.kills).toBe(
				kills.filter((k) => blue.has(k.killer)).length,
			);
			expect(state.red.kills).toBe(
				kills.filter((k) => !blue.has(k.killer)).length,
			);
		}
		expect(mutual).toBeGreaterThan(0);
	});
});
