import { type MatchEvent, mapSnapshot } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { nexusAt } from "./fixtures/nexus";
import { matchSetup } from "./fixtures/setup";
import { type Contest, MATCH_CONTESTS, matchDuration, playMatch } from "./loop";
import { playGame } from "./play";

/** What a kill pays its killer and what its assists share (#1301). */
const KILL = 300;
const ASSISTS = 150;

const SEEDS = [1, 2, 3, 7, 11, 42, 99, 123];
const LANES = ["top", "mid", "bot"] as const;

describe("map snapshots (Q4)", () => {
	it("has the start and one snapshot per minute played, all valid", () => {
		const { snapshots, state } = playGame(matchSetup({ seed: 42 }));
		expect(snapshots.map((s) => s.minute)).toEqual(
			Array.from({ length: state.minute + 1 }, (_, i) => i),
		);
		for (const snapshot of snapshots) mapSnapshot.parse(snapshot);
		expect(snapshots[0]).toMatchObject({
			blue: { gold: 0, kills: 0, dragons: 0, drakes: [], soul: false },
			red: { gold: 0, kills: 0, dragons: 0, drakes: [], soul: false },
		});
	});

	it("ends where playMatch ends and agrees with the events", () => {
		for (const seed of SEEDS) {
			const setup = matchSetup({ seed });
			const { snapshots, events } = playGame(setup);
			const { snapshots: direct } = playMatch(setup, MATCH_CONTESTS);
			expect(snapshots.at(-1)).toEqual(direct.at(-1));
			const last = snapshots.at(-1);
			const towers = (side: "blue" | "red", nexus: boolean) =>
				events.filter(
					(e) =>
						e.kind === "tower" && e.side !== side && (e.tier === 4) === nexus,
				).length;
			for (const side of ["blue", "red"] as const) {
				const s = last?.[side];
				expect(
					(s?.towers.top ?? 0) + (s?.towers.mid ?? 0) + (s?.towers.bot ?? 0),
				).toBe(towers(side, false));
				// Nexus towers come back (#883): only those still down count.
				expect(s?.nexusTowers).toBeLessThanOrEqual(towers(side, true));
				expect(s?.nexusRespawns).toHaveLength(s?.nexusTowers ?? -1);
				const count = (kind: string) =>
					events.filter((e) => e.kind === kind && e.side === side).length;
				expect(s?.dragons).toBe(count("dragon"));
				expect(s?.drakes).toEqual(
					events
						.filter((e) => e.kind === "dragon" && e.side === side)
						.map((e) => e.drake),
				);
				expect(s?.grubs).toBe(
					events
						.filter((e) => e.kind === "grub")
						.reduce((sum, e) => sum + (e.grubs?.[side] ?? 0), 0),
				);
				expect(s?.heralds).toBe(count("herald"));
				expect(s?.barons).toBe(count("baron"));
				expect(s?.elders).toBe(count("elder"));
			}
		}
	});

	/** The last snapshot has the player ids, K/D/A and gold of `match.ended`. */
	const expectSameEnd = (
		{ snapshots, facts }: ReturnType<typeof playGame>,
		message: string,
	) => {
		const ended = facts.find((fact) => fact.type === "match.ended");
		if (!ended) throw new Error("missing match.ended");
		const players = ended.players as {
			player: string;
			kills: number;
			deaths: number;
			assists: number;
			gold: number;
		}[];
		expect(snapshots.at(-1)?.players, message).toMatchObject(
			players.map(({ player, kills, deaths, assists, gold }) => ({
				player,
				kills,
				deaths,
				assists,
				gold,
			})),
		);
	};

	it("ends with the same player ids, K/D/A and gold as match.ended", () => {
		for (let seed = 1; seed <= 64; seed++)
			expectSameEnd(playGame(matchSetup({ seed })), `seed ${seed}`);
	});

	it("ends with them too when the game ends on an exact minute, without its passive gold", () => {
		const game = playGame(matchSetup({ seed: 1 }), [
			...MATCH_CONTESTS,
			nexusAt(26),
		]);
		expect(game.facts.at(-1)).toMatchObject({
			type: "match.ended",
			duration: 25 * 60,
		});
		expectSameEnd(game, "nexus at 25:00");
	});

	it("never decreases any player's K/D/A, gold or CS", () => {
		for (const seed of SEEDS) {
			const { snapshots } = playGame(matchSetup({ seed }));
			for (const [index, snapshot] of snapshots.entries()) {
				expect(snapshot.players).toHaveLength(10);
				const previous = snapshots[index - 1];
				for (const [slot, player] of snapshot.players.entries()) {
					const before = previous?.players[slot];
					expect(player.player).toBe(before?.player ?? player.player);
					for (const stat of [
						"kills",
						"deaths",
						"assists",
						"gold",
						"cs",
					] as const) {
						if (before)
							expect(player[stat]).toBeGreaterThanOrEqual(before[stat]);
						else expect(player[stat]).toBe(0);
					}
				}
			}
		}
	});

	/**
	 * The players at 9:30 of a game with only a lane trade at 9:10 and the
	 * nexus. With `scores`, blue's laner kills his rival in the trade, alone.
	 */
	const csAtTen = ({
		farming = 50,
		laneGold = 0,
		topDies = false,
		lane = "top",
		scores = false,
	}: {
		farming?: number;
		laneGold?: number;
		topDies?: boolean;
		lane?: "top" | "bot";
		scores?: boolean;
	} = {}) => {
		const setup = matchSetup();
		const match = {
			...setup.match,
			players: setup.match.players.map((player) => ({
				...player,
				attributes: { ...player.attributes, farming },
			})),
		};
		const testContest: Contest = {
			id: 99,
			due: (state) => state.minute === 10,
			resolve: () => {
				const base = {
					side: "blue",
					kills: [],
					chance: 10_000,
					causes: [],
				} satisfies Partial<MatchEvent>;
				const death = {
					...base,
					side: "red",
					kind: "kill",
					zone: "lane-top",
					second: 5,
					gold: { blue: 0, red: 0 },
					kills: [
						{
							killer: "shoal-top",
							victim: "forge-top",
							assists: [],
							respawnAt: 600,
						},
					],
				} satisfies Partial<MatchEvent>;
				return [
					...(topDies ? [death] : []),
					{
						...base,
						kind: "lane",
						zone: `lane-${lane}`,
						second: 10,
						gold: { blue: laneGold, red: 0 },
						kills: scores
							? [
									{
										killer: `forge-${lane}`,
										victim: `shoal-${lane}`,
										assists: [],
									},
								]
							: [],
					},
					{
						...base,
						kind: "nexus",
						zone: "base-red",
						second: 30,
						gold: { blue: 0, red: 0 },
					},
				];
			},
		};
		return playMatch({ ...setup, match }, [testContest]).snapshots.at(-1)
			?.players;
	};

	// #1174: 9:30 of a role's farm are 9.5 minutes of its pro CS up (86.1, 68,
	// 90.3, 99.1 and 10.8), whatever the farming attribute of both. The economy pays
	// the whole last minute; the CS counts only the seconds played.
	it.each([0, 100])(
		"derives CS from farm gold alone when both farm the same (farming %i)",
		(farming) => {
			const cs = csAtTen({ farming })?.map((line) => line.cs);
			expect(cs).toEqual([86, 68, 90, 99, 11, 86, 68, 90, 99, 11]);
		},
	);

	it("takes the CS a player does not farm while he is down", () => {
		const players = csAtTen({ topDies: true });
		const cs = players?.map((line) => line.cs);
		// Down from 9:05 until his timer is up, within the 9:30 played.
		const back = players?.[0]?.respawnAt ?? 0;
		expect(back).toBeGreaterThan(545);
		expect(back).toBeLessThanOrEqual(570);
		// Gold is paid in whole units, so it can round to either side.
		const exact = ((570 - (back - 545)) * 9.06) / 60;
		expect(cs?.[0]).toBeGreaterThan(exact - 1);
		expect(cs?.[0]).toBeLessThan(exact + 1);
		expect(cs?.slice(1)).toEqual([68, 90, 99, 11, 86, 68, 90, 99, 11]);
	});

	// The gold of a kill in a lane trade is not farm: the kill, the solo
	// bonus and an assist bag nobody took (#1174).
	it.each([
		["top", 150 + KILL],
		["bot", 150 + KILL + ASSISTS],
	] as const)(
		"a kill in a %s lane trade adds no CS to the winner's lane",
		(lane, laneGold) => {
			const farm = csAtTen({ lane, laneGold: 150 });
			const killed = csAtTen({ lane, laneGold, scores: true });
			const blue = (players: typeof farm) =>
				players?.slice(0, 5).map((line) => line.cs);
			expect(blue(killed)).toEqual(blue(farm));
		},
	);

	// Lane pressure can pay a won lane less than 150 (#907): its kill does not
	// fill the farm up to 150.
	it.each([
		["top", KILL],
		["bot", KILL + ASSISTS],
	] as const)(
		"a %s lane trade that paid 60 farms the same with or without a kill",
		(lane, kill) => {
			const farm = csAtTen({ lane, laneGold: 60 });
			const killed = csAtTen({ lane, laneGold: 60 + kill, scores: true });
			const blue = (players: typeof farm) =>
				players?.slice(0, 5).map((line) => line.cs);
			expect(blue(killed)).toEqual(blue(farm));
		},
	);

	it("increases CS for the role and side that won lane gold", () => {
		const baseline = csAtTen();
		const withWin = csAtTen({ laneGold: 150 });
		expect(withWin).toHaveLength(10);
		expect(withWin?.[0]?.cs).toBeGreaterThan(baseline?.[0]?.cs ?? 0);
		expect(withWin?.slice(1).map((line) => line.cs)).toEqual(
			baseline?.slice(1).map((line) => line.cs),
		);
	});

	it("never lowers lane towers, kills, gold or objectives from one minute to the next", () => {
		for (const seed of SEEDS) {
			const { snapshots } = playGame(matchSetup({ seed }));
			for (let i = 1; i < snapshots.length; i++) {
				for (const side of ["blue", "red"] as const) {
					const a = snapshots[i - 1]?.[side];
					const b = snapshots[i]?.[side];
					if (!a || !b) throw new Error("missing snapshot");
					expect(b.gold).toBeGreaterThanOrEqual(a.gold);
					expect(b.kills).toBeGreaterThanOrEqual(a.kills);
					// A nexus tower is down until its second, then back (#883, #904).
					const due = a.nexusRespawns.filter((back) => back <= i * 60);
					expect(b.nexusTowers).toBeGreaterThanOrEqual(
						a.nexusTowers - due.length,
					);
					expect(b.dragons).toBeGreaterThanOrEqual(a.dragons);
					for (const lane of LANES) {
						expect(b.towers[lane]).toBeGreaterThanOrEqual(a.towers[lane]);
					}
				}
			}
		}
	});

	it("shows a fallen inhibitor with the second it is back until then (#904)", () => {
		let seen = 0;
		for (const seed of SEEDS) {
			const { snapshots, events } = playGame(matchSetup({ seed }));
			// The last snapshot is the map as the nexus falls (#1073).
			const end = matchDuration(events.at(-1));
			const readAt = (s: (typeof snapshots)[number]) =>
				s === snapshots.at(-1) ? end : s.minute * 60;
			for (const snapshot of snapshots) {
				for (const side of ["blue", "red"] as const) {
					for (const lane of LANES) {
						const back = snapshot[side].inhibitors[lane];
						if (back === null) continue;
						seen++;
						expect(back).toBeGreaterThan(readAt(snapshot));
						// Down at the end of every minute until it is back, then null.
						const up = snapshots.find((s) => readAt(s) >= back);
						if (up) expect(up[side].inhibitors[lane]).not.toBe(back);
					}
				}
			}
		}
		expect(seen).toBeGreaterThan(0);
	});

	it("marks the soul at four dragons and keeps active buffs only until they end", () => {
		for (const seed of SEEDS) {
			const { snapshots } = playGame(matchSetup({ seed }));
			for (const snapshot of snapshots) {
				for (const side of ["blue", "red"] as const) {
					const s = snapshot[side];
					expect(s.soul).toBe(s.dragons >= 4);
					expect(s.drakes).toHaveLength(s.dragons);
					// The soul is the map's element, known once a side earns it (#910).
					expect(s.soulType).toBe(s.soul ? s.drakes?.[3] : undefined);
					if (!s.soul) expect(s).not.toHaveProperty("soulType");
					for (const end of Object.values(s.buffs)) {
						if (end !== null) expect(end).toBeGreaterThan(snapshot.minute);
					}
				}
			}
		}
	});
});
