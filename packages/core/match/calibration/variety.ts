import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import type timelines from "../../content/real/timelines.json";

// Measures of plan 45 (#1395, #1397): moments of kills, gank kills, plates,
// sieges and grubs.

/** Deaths 15 s or less apart are one moment, as in the pro digest (E0). */
const MOMENT_GAP = 15;
/** 14:00, in seconds of the game. */
const FOURTEEN = 14 * 60;
/** 2:00: the deaths before it stand for the pros' level-1 deaths (K69, E5). */
const TWO = 2 * 60;
/** Spans of 5 minutes of K66; the last is open, as the pros'. */
const PLATE_SPANS = [0, 5, 10, 15, 20, 25, 30, 35] as const;
/** Seconds after a siege its pit's objective still makes it a poke, as the pros'. */
const POKE_WINDOW = 90;
/** The pit objectives next to each lane. */
const NEXT_TO: Readonly<Record<string, readonly string[]>> = {
	"lane-top": ["herald", "baron"],
	"lane-mid": ["dragon", "elder", "herald", "baron"],
	"lane-bot": ["dragon", "elder"],
};

const deathSeconds = (events: readonly MatchEvent[]) =>
	events
		.flatMap((e) =>
			e.kills.map((k) => (e.minute - 1) * 60 + e.second + (k.fightSecond ?? 0)),
		)
		.sort((a, b) => a - b);

/** The moments of a game, each with its first second and its deaths. */
function moments(events: readonly MatchEvent[]) {
	const found: { start: number; deaths: number }[] = [];
	let last = Number.NEGATIVE_INFINITY;
	for (const second of deathSeconds(events)) {
		const current = found.at(-1);
		if (current && second - last <= MOMENT_GAP) current.deaths++;
		else found.push({ start: second, deaths: 1 });
		last = second;
	}
	return found;
}

/** Kinds whose kills can be under a tower: their `tier` says so (E4). */
const UNDER_TOWER = new Set<MatchEvent["kind"]>([
	"gank",
	"lane",
	"kill",
	"fight",
	"dive",
]);

/**
 * K68 of one game, as the pros count it: in a play under a tower, the deaths
 * of the tower's side are dive kills and the others', divers' deaths. The
 * tower is the side's that did not start the play (E4).
 */
function divesOf(
	events: readonly MatchEvent[],
	sides: ReadonlyMap<string, Side>,
) {
	let diveKills = 0;
	let diverDeaths = 0;
	for (const e of events) {
		if (e.tier === undefined || !UNDER_TOWER.has(e.kind)) continue;
		const divers = e.initiator ?? e.side;
		for (const k of e.kills) {
			if (sides.get(k.victim) === divers) diverDeaths++;
			else diveKills++;
		}
	}
	return { diveKills, diverDeaths };
}

/**
 * K69 of one game (E5): the deaths before 2:00, and the kills before 14:00
 * in the victim's own jungle, of any kind of play, as the pros count them.
 */
function invadesOf(
	events: readonly MatchEvent[],
	sides: ReadonlyMap<string, Side>,
) {
	let deathsBefore2 = 0;
	let ownJungleKills = 0;
	for (const e of events)
		for (const k of e.kills) {
			const second = (e.minute - 1) * 60 + e.second + (k.fightSecond ?? 0);
			if (second < TWO) deathsBefore2++;
			if (
				second < FOURTEEN &&
				e.zone.startsWith(`jungle-${sides.get(k.victim)}-`)
			)
				ownJungleKills++;
		}
	return { deathsBefore2, ownJungleKills };
}

/**
 * What plan 45 measures of one game; `roles` and `sides` give each player's
 * role and side.
 */
export function varietyOf(
	events: readonly MatchEvent[],
	roles: ReadonlyMap<string, Role>,
	sides: ReadonlyMap<string, Side>,
) {
	const all = moments(events);
	const early = all.filter((m) => m.start < FOURTEEN);
	const late = all.filter((m) => m.start >= FOURTEEN);
	const grubs = events.find((e) => e.kind === "grub")?.grubs;
	const at = (e: MatchEvent) => (e.minute - 1) * 60 + e.second;
	const plates = PLATE_SPANS.map((from, i) =>
		events
			.filter(
				(e) =>
					at(e) >= from * 60 &&
					(i === PLATE_SPANS.length - 1 || at(e) < (from + 5) * 60),
			)
			.reduce(
				(sum, e) => sum + (e.plates ? e.plates.blue + e.plates.red : 0),
				0,
			),
	);
	const sieges = events.filter((e) => e.kind === "siege");
	const poked = sieges.map((siege) =>
		events.find(
			(e) =>
				(NEXT_TO[siege.zone] ?? []).includes(e.kind) &&
				at(e) > at(siege) &&
				at(e) <= at(siege) + POKE_WINDOW,
		),
	);
	return {
		moments: all.length,
		momentsBefore14: early.length,
		singleBefore14: early.filter((m) => m.deaths === 1).length,
		singleFrom14: late.filter((m) => m.deaths === 1).length,
		/** The role of each victim of a hunt (K64). */
		hunted: events
			.filter((e) => e.kind === "kill")
			.flatMap((e) => e.kills.flatMap((k) => roles.get(k.victim) ?? [])),
		gankKills: events
			.filter((e) => e.kind === "gank")
			.reduce((sum, e) => sum + e.kills.length, 0),
		...divesOf(events, sides),
		...invadesOf(events, sides),
		/** Invades (E5). */
		invades: events.filter((e) => e.kind === "invade").length,
		/** Dives, and those the defender denied (E4). */
		dives: events.filter((e) => e.kind === "dive").length,
		divesDenied: events.filter(
			(e) => e.kind === "dive" && e.initiator !== e.side,
		).length,
		plates,
		/** Sieges, those followed by their pit's objective and those the sieging side took (E3). */
		sieges: sieges.length,
		pokes: poked.filter((e) => e !== undefined).length,
		pokesWon: poked.filter(
			(e, i) => e !== undefined && e.side === sieges[i]?.side,
		).length,
		grubs: !grubs
			? ("none" as const)
			: grubs.blue === 0 || grubs.red === 0
				? ("sweep" as const)
				: ("split" as const),
	};
}

/** The plays of K23–K26 in one game. */
export function playsOf(events: readonly MatchEvent[]) {
	const allKills = events.flatMap((e) => e.kills);
	const firstKill = events.find((e) => e.kills.length > 0);
	const opening = allKills.find((k) => k.firstBlood);
	return {
		/** Minute of the opening kill, and whether it had assistants. */
		firstBloodMinute: firstKill?.minute ?? null,
		firstBloodAssisted: (opening?.assists.length ?? 0) > 0,
		soloKills: allKills.filter((k) => k.soloKill).length,
		shutdowns: allKills.filter((k) => k.shutdown).length,
		shutdownGold: allKills.reduce((sum, k) => sum + (k.shutdown ?? 0), 0),
		aces: allKills.filter((k) => k.ace).length,
		topSpree: allKills.reduce(
			(top, k) => ((k.spree ?? 0) > top ? (k.spree ?? 0) : top),
			0,
		),
		steals: events.filter((e) => e.steal).length,
	};
}

type Variety = ReturnType<typeof varietyOf>;

const PRO_SIEGE_COUNT = plays.sieges.rate.reduce(
	(sum, [sieges = 0]) => sum + sieges,
	0,
);
const PRO_GAMES = Object.values(plays.games).reduce(
	(sum, games) => sum + games,
	0,
);
const PRO_SIEGES = PRO_SIEGE_COUNT / PRO_GAMES;
/** The pros' invades a game: lone kills in a jungle from 2:00 plus level-1 games. */
const PRO_INVADES =
	plays.invades.minutes.reduce((sum, n) => sum + n, 0) +
	plays.invades.level1.games;
const [proWon = 0, proTraded = 0, proLost = 0] = plays.dives.outcomes;
const PRO_DIVES = (proWon + proTraded + proLost) / PRO_GAMES;
const PRO_DENIED = ((proLost * 100) / (proWon + proTraded + proLost)).toFixed(
	1,
);
const percent = (part: number, whole: number) =>
	whole > 0 ? ((part * 100) / whole).toFixed(1) : "0.0";

/** K62–K67 of a sample against the pro (E0), as rows of the report. */
export function varietyLines(
	variety: readonly Variety[],
	pro: typeof timelines.variety,
): string[][] {
	const values = (value: (v: Variety) => number) => variety.map(value);
	const mean = (value: (v: Variety) => number) =>
		(values(value).reduce((sum, x) => sum + x, 0) / variety.length).toFixed(2);
	const spread = (value: (v: Variety) => number) => {
		const list = [...values(value)].sort((a, b) => a - b);
		const at = (share: number) =>
			list[(list.length * share - ((list.length * share) % 1)) | 0] ?? 0;
		return `${mean(value)} (${at(0.1)}–${at(0.9)})`;
	};
	const sum = (value: (v: Variety) => number) =>
		values(value).reduce((total, x) => total + x, 0);
	const proSpread = (s: { per100: number; p10: number; p90: number }) =>
		`${(s.per100 / 100).toFixed(2)} (${s.p10}–${s.p90})`;
	const share = (kind: Variety["grubs"]) =>
		(
			(variety.filter((v) => v.grubs === kind).length * 100) /
			variety.length
		).toFixed(1);
	return [
		[
			"K62 moments before 14:00",
			spread((v) => v.momentsBefore14),
			proSpread(pro.moments.before14),
		],
		[
			"K62 moments in the game",
			spread((v) => v.moments),
			proSpread(pro.moments.all),
		],
		[
			"K63 single deaths before 14:00",
			spread((v) => v.singleBefore14),
			proSpread(pro.single.before14),
		],
		[
			"K63 single deaths from 14:00",
			spread((v) => v.singleFrom14),
			proSpread(pro.single.from14),
		],
		["K65 gank kills", spread((v) => v.gankKills), proSpread(pro.ganks)],
		["K68 dive kills", spread((v) => v.diveKills), proSpread(pro.dives.kills)],
		[
			"K68 divers' deaths per game / success, %",
			`${mean((v) => v.diverDeaths)} / ${percent(
				sum((v) => v.diveKills),
				sum((v) => v.diveKills + v.diverDeaths),
			)}`,
			`${(pro.dives.diverDeaths.per100 / 100).toFixed(2)} / ${pro.dives.successBp / 100}`,
		],
		[
			"E4 dive plays per game / denied, %",
			`${mean((v) => v.dives)} / ${percent(
				sum((v) => v.divesDenied),
				sum((v) => v.dives),
			)}`,
			`${PRO_DIVES.toFixed(2)} / ${PRO_DENIED}`,
		],
		[
			"K69 games with a death before 2:00 (level 1), %",
			percent(
				variety.filter((v) => v.deathsBefore2 > 0).length,
				variety.length,
			),
			(pro.invades.level1.bp / 100).toFixed(1),
		],
		[
			"K69 kills in the victim's own jungle before 14:00",
			spread((v) => v.ownJungleKills),
			proSpread(pro.invades.kills),
		],
		[
			"E5 invades per game",
			mean((v) => v.invades),
			(PRO_INVADES / PRO_GAMES).toFixed(2),
		],
		[
			"K66 plates per game",
			spread((v) => v.plates.reduce((sum, x) => sum + x, 0)),
			proSpread(pro.plates.perGame),
		],
		...PLATE_SPANS.map((from, i) => [
			`K66 plates from minute ${from}`,
			mean((v) => v.plates[i] ?? 0),
			((pro.plates.spans[i]?.plates100 ?? 0) / 100).toFixed(2),
		]),
		["E3 sieges per game", mean((v) => v.sieges), PRO_SIEGES.toFixed(2)],
		[
			"E3 pokes, % of sieges / taken by the sieging side, %",
			`${percent(
				sum((v) => v.pokes),
				sum((v) => v.sieges),
			)} / ${percent(
				sum((v) => v.pokesWon),
				sum((v) => v.pokes),
			)}`,
			`${percent(plays.sieges.pokes[0] ?? 0, PRO_SIEGE_COUNT)} / ${percent(plays.sieges.pokes[1] ?? 0, plays.sieges.pokes[0] ?? 0)}`,
		],
		[
			"K67 grubs sweep / split / none, %",
			`${share("sweep")} / ${share("split")} / ${share("none")}`,
			`${pro.grubs.sweepBp / 100} / ${pro.grubs.splitBp / 100} / ${pro.grubs.noneBp / 100}`,
		],
	];
}
