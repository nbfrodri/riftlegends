import type { MapSnapshot, MatchView } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { spellTimers, ultTimers } from "../src/renderer/match/spell-timers";

type Fact = MatchView["facts"][number];
type Event = Extract<Fact, { type: "match.event" }>;

const side = {
	gold: 0,
	kills: 0,
	towers: { top: 0, mid: 0, bot: 0 },
	nexusTowers: 0,
	nexusRespawns: [],
	inhibitors: { top: null, mid: null, bot: null },
	dragons: 0,
	soul: false,
	heralds: 0,
	grubs: 0,
	barons: 0,
	elders: 0,
	buffs: { herald: null, baron: null, elder: null },
} satisfies MapSnapshot["blue"];
const roles = ["top", "jungle", "mid", "bot", "support"];
const ids = [...roles.map((r) => `b-${r}`), ...roles.map((r) => `r-${r}`)];
const line = (player: string) => ({
	player,
	kills: 0,
	deaths: 0,
	assists: 0,
	gold: 0,
	cs: 0,
});
/** The map at the start of minute 3 (second 120): blue mid's Flash back at 200. */
const snapshot: MapSnapshot = {
	minute: 2,
	blue: side,
	red: side,
	players: ids.map((player) => ({
		...line(player),
		spells: [
			{ id: "flash", readyAt: player === "b-mid" ? 200 : 0 },
			{ id: player.endsWith("jungle") ? "smite" : "teleport", readyAt: 0 },
		],
	})),
};
const gank = (
	minute: number,
	second: number,
	spent: Event["spent"],
): Event => ({
	type: "match.event",
	game: 1,
	minute,
	second,
	kind: "gank",
	side: "blue",
	zone: "lane-top",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
	spent,
});
// Minute 3, second 20 is the game's second 140: red top spends Teleport.
const facts = [
	gank(3, 20, {
		blue: [],
		red: [{ role: "top", resource: "teleport", readyAt: 380 }],
	}),
];

test("#374: each player's two spells, in their order, with the seconds left on cooldown", () => {
	const timers = spellTimers(snapshot, facts, 130);
	expect(timers.get("b-mid")).toEqual([
		{ id: "flash", readyIn: 70 },
		{ id: "teleport" },
	]);
	expect(timers.get("b-jungle")).toEqual([{ id: "flash" }, { id: "smite" }]);
	expect(timers.size).toBe(10);
});

test("#374: a spell spent during the minute goes on cooldown at its event's second, on its own side and role", () => {
	expect(spellTimers(snapshot, facts, 139).get("r-top")).toEqual([
		{ id: "flash" },
		{ id: "teleport" },
	]);
	expect(spellTimers(snapshot, facts, 140).get("r-top")).toEqual([
		{ id: "flash" },
		{ id: "teleport", readyIn: 240, fraction: 1 },
	]);
	// Blue top carries Teleport too, and spent nothing.
	expect(spellTimers(snapshot, facts, 140).get("b-top")).toEqual([
		{ id: "flash" },
		{ id: "teleport" },
	]);
});

test("#374: a spell is ready again at its second", () => {
	expect(spellTimers(snapshot, facts, 199).get("b-mid")?.[0]).toEqual({
		id: "flash",
		readyIn: 1,
	});
	expect(spellTimers(snapshot, facts, 200).get("b-mid")?.[0]).toEqual({
		id: "flash",
	});
});

test("#374: older logs without spells show none", () => {
	const old = { ...snapshot, players: ids.map(line) };
	expect(spellTimers(old, facts, 140)).toEqual(new Map());
});

/** #1183: the ultimate has its own second, and a cast spends it like a spell. */
const withUlt = (readyAt: Record<string, number | undefined>): MapSnapshot => ({
	...snapshot,
	players: snapshot.players.map((p) => ({
		...p,
		...(readyAt[p.player] !== undefined && { ultReadyAt: readyAt[p.player] }),
	})),
});

test("#1183: each player's ultimate with the seconds left, and none in older logs", () => {
	const timers = ultTimers(withUlt({ "b-mid": 200, "b-top": 0 }), [], 130);
	expect(timers.get("b-mid")).toEqual({ readyIn: 70 });
	expect(timers.get("b-top")).toEqual({});
	expect(timers.has("r-top")).toBe(false);
});

test("#1183: an ultimate cast later in the minute goes on cooldown at its event", () => {
	const cast = [
		gank(3, 20, {
			blue: [{ role: "jungle", resource: "ult", readyAt: 420 }],
			red: [],
		}),
	];
	const all = withUlt(Object.fromEntries(ids.map((id) => [id, 0])));
	expect(ultTimers(all, cast, 139).get("b-jungle")).toEqual({});
	expect(ultTimers(all, cast, 140).get("b-jungle")).toEqual({
		readyIn: 280,
		fraction: 1,
	});
	expect(ultTimers(all, cast, 140).get("r-jungle")).toEqual({});
});

test("#1496: snapshot cooldowns and successive casts use each cast's own duration", () => {
	const map = withUlt({ "b-mid": 200 });
	const cast = (minute: number, second: number, readyAt: number) =>
		gank(minute, second, {
			blue: [
				{ role: "mid", resource: "flash", readyAt },
				{ role: "mid", resource: "ult", readyAt },
			],
			red: [],
		});
	const history = [cast(2, 20, 200), cast(4, 25, 225), cast(4, 50, 260)];
	for (const [second, fraction] of [
		[140, 0.5],
		[200, undefined],
		[205, 1],
		[215, 0.5],
		[225, undefined],
		[230, 1],
		[245, 0.5],
		[260, undefined],
	] as const) {
		expect(spellTimers(map, history, second).get("b-mid")?.[0]?.fraction).toBe(
			fraction,
		);
		expect(ultTimers(map, history, second).get("b-mid")?.fraction).toBe(
			fraction,
		);
	}
});

test("#1496: a cooldown with no recorded cast has no total, so no sweep", () => {
	const map = withUlt({ "b-mid": 200 });
	expect(spellTimers(map, [], 140).get("b-mid")?.[0]).toEqual({
		id: "flash",
		readyIn: 60,
	});
	expect(ultTimers(map, [], 140).get("b-mid")).toEqual({ readyIn: 60 });
});

// Plan 35 (#911): a hextech dragon shortens a cooldown already running, so
// the snapshot's second is sooner than the one its cast recorded.
test("#911: an ultimate a hextech dragon hastened is back at the snapshot's second, not at its cast's", () => {
	const cast = [
		gank(2, 0, {
			blue: [{ role: "mid", resource: "ult", readyAt: 160 }],
			red: [],
		}),
	];
	const all = withUlt(Object.fromEntries(ids.map((id) => [id, 0])));
	const hastened = withUlt({ "b-mid": 155 });
	expect(ultTimers(hastened, cast, 130).get("b-mid")).toEqual({
		readyIn: 25,
		fraction: 25 / 95,
	});
	expect(ultTimers(all, cast, 130).get("b-top")).toEqual({});
});

// The next snapshot has the shorter cooldown, and it counts from the dragon's
// second, not from the end of its minute.
test("#911: during its minute, a hextech dragon shortens its side's ultimates from its second", () => {
	const spent = (role: "mid" | "bot", readyAt: number) => ({
		blue: [{ role, resource: "ult" as const, readyAt }],
		red: [],
	});
	const dragon: Event = {
		...gank(3, 30, spent("bot", 270)),
		kind: "dragon",
		drake: "hextech",
	};
	const map = withUlt({ "b-mid": 190, "b-bot": 0, "b-top": 0, "r-mid": 190 });
	// Bot spent his in the dragon's own contest; top casts after it.
	const next = withUlt({
		"b-mid": 188,
		"b-bot": 264,
		"b-top": 290,
		"r-mid": 190,
	});
	const history = [
		dragon,
		gank(3, 50, {
			blue: [{ role: "top", resource: "ult", readyAt: 290 }],
			red: [],
		}),
	];
	const at = (second: number, id: string) =>
		ultTimers(map, history, second, next).get(id)?.readyIn;
	expect(at(149, "b-mid")).toBe(41);
	expect(at(150, "b-mid")).toBe(38);
	expect(at(188, "b-mid")).toBeUndefined();
	expect(at(150, "b-bot")).toBe(114);
	expect(at(150, "r-mid")).toBe(40);
	expect(at(160, "b-top")).toBeUndefined();
	expect(at(170, "b-top")).toBe(120);
	// Another type, or the rival's, changes nothing.
	const other = [{ ...dragon, drake: "ocean" as const }];
	expect(ultTimers(map, other, 150, next).get("b-mid")?.readyIn).toBe(40);
	const rival = [{ ...dragon, side: "red" as const, spent: undefined }];
	expect(ultTimers(map, rival, 150, next).get("b-mid")?.readyIn).toBe(40);
});

test("#911: an ultimate cast again before the next snapshot keeps its own deadline until then", () => {
	const dragon: Event = {
		...gank(3, 10, undefined),
		kind: "dragon",
		drake: "hextech",
	};
	const again = gank(3, 50, {
		blue: [{ role: "mid", resource: "ult", readyAt: 290 }],
		red: [],
	});
	const timers = (second: number) =>
		ultTimers(
			withUlt({ "b-mid": 165 }),
			[dragon, again],
			second,
			withUlt({ "b-mid": 290 }),
		).get("b-mid")?.readyIn;
	expect(timers(140)).toBe(25);
	expect(timers(170)).toBe(120);
});
