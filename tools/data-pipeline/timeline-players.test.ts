import { expect, test } from "vitest";
import { digestTimeline } from "./timelines.ts";

// D1 to D4 of plan 42: the per-participant detail of a Riot timeline.

const ms = (seconds: number) => seconds * 1000;
const pids = Array.from({ length: 10 }, (_, index) => index + 1);

/**
 * Frames every minute up to `minutes`. Participant `pid` has at minute `m`
 * gold `1000 m + pid`, minions `8 m + pid`, jungle camps `pid` and experience
 * `500 m + pid`; the last frame has damage taken `1000 pid`.
 */
const timeline = (
	minutes: number,
	events: object[] = [],
	options: { damage?: boolean } = {},
) => ({
	frames: Array.from({ length: minutes + 1 }, (_, minute) => ({
		timestamp: ms(minute * 60) + 41,
		participantFrames: Object.fromEntries(
			pids.map((pid) => [
				String(pid),
				{
					totalGold: 1000 * minute + pid,
					minionsKilled: 8 * minute + pid,
					jungleMinionsKilled: pid,
					xp: 500 * minute + pid,
					...(options.damage === false || minute < minutes
						? {}
						: { damageStats: { totalDamageTaken: 1000 * pid } }),
				},
			]),
		),
		events:
			minute === minutes
				? [
						...events,
						{ type: "GAME_END", winningTeam: 100, timestamp: ms(minute * 60) },
					]
				: [],
	})),
});

const mark = (minute: number) =>
	pids.map((pid) => [
		1000 * minute + pid,
		8 * minute + 2 * pid,
		500 * minute + pid,
	]);

test("D1: gold, CS (minions and jungle) and experience at the 10:00 and 15:00 frames", () => {
	const { players } = digestTimeline(timeline(20));
	expect(players.at10).toEqual(mark(10));
	expect(players.at15).toEqual(mark(15));
});

test("D1: a game shorter than 15 minutes has no 15:00 mark, one shorter than 10 neither", () => {
	expect(digestTimeline(timeline(14)).players.at10).toEqual(mark(10));
	expect(digestTimeline(timeline(14)).players.at15).toBeNull();
	expect(digestTimeline(timeline(9)).players.at10).toBeNull();
});

test("D2: wards placed, cleared and control wards placed per participant", () => {
	const ward = (creatorId: number, wardType = "YELLOW_TRINKET") => ({
		type: "WARD_PLACED",
		creatorId,
		wardType,
		timestamp: ms(100),
	});
	const kill = (killerId: number) => ({
		type: "WARD_KILL",
		killerId,
		wardType: "CONTROL_WARD",
		timestamp: ms(200),
	});
	const { players } = digestTimeline(
		timeline(20, [
			ward(1),
			ward(1, "CONTROL_WARD"),
			ward(7, "SIGHT_WARD"),
			kill(7),
			kill(7),
			// No owner: it counts for nobody.
			ward(0),
			kill(0),
		]),
	);
	expect(players.wards[0]).toEqual([2, 0, 1]);
	expect(players.wards[6]).toEqual([1, 2, 0]);
	expect(players.wards.flat().reduce((sum, n) => sum + n, 0)).toBe(6);
});

test("each participant's CS (minions and jungle) in the last frame, to check who played where", () => {
	expect(digestTimeline(timeline(20)).players.csEnd).toEqual(
		pids.map((pid) => 8 * 20 + 2 * pid),
	);
	const broken = timeline(20);
	(
		broken.frames.at(-1)?.participantFrames["4"] as { minionsKilled?: unknown }
	).minionsKilled = "x";
	expect(digestTimeline(broken).players.csEnd).toBeNull();
});

test("only wards count: no Teemo mushrooms or unknown types (review S2)", () => {
	const events = ["TEEMO_MUSHROOM", "UNDEFINED", "BLUE_TRINKET"].flatMap(
		(wardType) => [
			{ type: "WARD_PLACED", creatorId: 2, wardType, timestamp: ms(100) },
			{ type: "WARD_KILL", killerId: 9, wardType, timestamp: ms(200) },
		],
	);
	const { players } = digestTimeline(timeline(20, events));
	expect([players.wards[1], players.wards[8]]).toEqual([
		[1, 0, 0],
		[0, 1, 0],
	]);
});

test("D3: damage taken is the last frame's totalDamageTaken", () => {
	expect(digestTimeline(timeline(20)).players.damageTaken).toEqual(
		pids.map((pid) => 1000 * pid),
	);
});

test("D3: a last frame without damage stats gives no damage taken", () => {
	expect(
		digestTimeline(timeline(20, [], { damage: false })).players.damageTaken,
	).toBeNull();
});

const kill = (
	second: number,
	killerId: number,
	victimId: number,
	assistingParticipantIds?: number[],
) => ({
	type: "CHAMPION_KILL",
	timestamp: ms(second),
	killerId,
	victimId,
	...(assistingParticipantIds ? { assistingParticipantIds } : {}),
});

test("D4: first blood names its killer and assistants; a kill without assists is a solo kill", () => {
	const { players } = digestTimeline(
		timeline(20, [
			kill(300, 3, 8, [1, 2]),
			kill(400, 6, 1),
			kill(500, 6, 2, []),
			kill(600, 9, 3, [10]),
		]),
	);
	expect(players.firstBlood).toEqual({ killer: 3, assists: [1, 2] });
	expect(players.soloKills).toEqual([0, 0, 0, 0, 0, 2, 0, 0, 0, 0]);
});

test("D4: an execution's first blood has no killer, and it is no solo kill", () => {
	const { players } = digestTimeline(
		timeline(20, [kill(300, 0, 8), kill(400, 2, 9)]),
	);
	expect(players.firstBlood).toEqual({ killer: null, assists: [] });
	expect(players.soloKills).toEqual([0, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("D4: a game without kills has no first blood", () => {
	expect(digestTimeline(timeline(20)).players.firstBlood).toBeNull();
});

test("D4: pauses change nothing", () => {
	const events = [kill(300, 3, 8, [1]), kill(400, 6, 1)];
	const paused = [
		{ type: "PAUSE_END", timestamp: ms(250) },
		...events,
		{ type: "PAUSE_START", timestamp: ms(450), realTimestamp: 1 },
	];
	expect(digestTimeline(timeline(20, paused))).toEqual(
		digestTimeline(timeline(20, events)),
	);
});

test("the detail keeps no names or ids", () => {
	const text = JSON.stringify(
		digestTimeline({
			...timeline(20, [kill(300, 3, 8, [1])]),
			participants: [{ participantId: 1, puuid: "secret-player-id" }],
		}).players,
	);
	expect(text).not.toMatch(/secret|puuid|CHAMPION|WARD/);
});
