import { decodeFact, draftFacts, encodeFact } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { CONTEST_IDS } from "../rng/scopes";
import type { Contest } from "./contests/contest";
import { matchSetup } from "./fixtures/setup";
import { playGame, playGameFacts } from "./play";

const facts = (seed = 42) => playGame(matchSetup({ seed })).facts;

describe("what the loser's coach adapts to", () => {
	/** A game of one play of its `kind`, unlikely, and a nexus. */
	const edgeOf = (kind: "siege" | "dragon", minute: number) => {
		const plain = {
			side: "blue" as const,
			second: 0,
			kills: [],
			causes: [],
		};
		const gold = { blue: 0, red: 0 };
		const play: Contest = {
			id: CONTEST_IDS.platesTop,
			due: (state) => state.minute === minute,
			resolve: () => [{ ...plain, kind, zone: "lane-top", gold, chance: 1000 }],
		};
		const nexus: Contest = {
			id: CONTEST_IDS.platesMid,
			due: (state) => state.minute === 20,
			resolve: () => [
				{ ...plain, kind: "nexus", zone: "base-red", gold, chance: 5000 },
			],
		};
		return playGame(matchSetup(), [play, nexus]).edge;
	};

	it("is the lane in the plates before 15:00, and the siege from it (#2028)", () => {
		expect(edgeOf("siege", 15)).toBe("lane");
		expect(edgeOf("siege", 16)).toBe("siege");
		expect(edgeOf("dragon", 15)).toBe("objective");
	});
});

describe("playGame", () => {
	it("emits match.started, its events and match.ended, all valid facts", () => {
		const list = facts();
		expect(list[0]?.type).toBe("match.started");
		expect(list.at(-1)?.type).toBe("match.ended");
		const events = list.slice(1, -1);
		expect(events.length).toBeGreaterThan(10);
		expect(events.every((f) => f.type === "match.event")).toBe(true);
		list.forEach((fact, position) => {
			const line = encodeFact({ ...fact, position });
			expect(decodeFact(draftFacts, line)).toEqual({ ...fact, position });
		});
	});

	it("is the same game for the same seed", () => {
		expect(facts(7)).toEqual(facts(7));
		expect(facts(7)).not.toEqual(facts(8));
	});

	it("gives the same game without its map (#1751)", () => {
		for (let seed = 0; seed < 5; seed++) {
			const { snapshots, ...game } = playGame(matchSetup({ seed }));
			expect(snapshots.length).toBeGreaterThan(1);
			expect(playGameFacts(matchSetup({ seed }))).toEqual(game);
		}
	});

	it("names the team whose side destroyed the nexus", () => {
		const { winner, events, facts: list } = playGame(matchSetup());
		const nexus = events.find((e) => e.kind === "nexus");
		const ended = list.at(-1);
		expect(winner).toBe(nexus?.side === "blue" ? "forge" : "shoal");
		expect(ended).toMatchObject({ winner });
	});

	it("points the decisive contests at events the winner won", () => {
		const { winner, events, facts: list } = playGame(matchSetup());
		const ended = list.at(-1) as unknown as { decisive: { event: number }[] };
		expect(ended.decisive.length).toBeGreaterThan(0);
		const side = winner === "forge" ? "blue" : "red";
		for (const { event } of ended.decisive) {
			expect(events[event]?.side).toBe(side);
		}
	});
});

it("reports timed multikills from the simulated fights in match.ended", () => {
	const games = Array.from({ length: 24 }, (_, seed) =>
		playGame(matchSetup({ seed })),
	);
	const expected = games.map(({ events }) =>
		events.flatMap((event, index) =>
			event.kills.flatMap((kill) =>
				"multikill" in kill
					? [{ event: index, killer: kill.killer, count: kill.multikill }]
					: [],
			),
		),
	);
	expect(expected.flat().length).toBeGreaterThan(0);
	expect(games.map(({ facts }) => facts.at(-1))).toEqual(
		expected.map((multikills) => expect.objectContaining({ multikills })),
	);
	for (const { events } of games) {
		for (const event of events.filter((e) => e.kind === "fight")) {
			const times = event.kills.map((kill) =>
				"fightSecond" in kill ? kill.fightSecond : undefined,
			);
			expect(times[0]).toBe(0);
			// Two can fall in the same second, as with the pros (#1467).
			for (let i = 1; i < times.length; i++) {
				expect(times[i]).toBeGreaterThanOrEqual(times[i - 1] as number);
			}
		}
	}
});
