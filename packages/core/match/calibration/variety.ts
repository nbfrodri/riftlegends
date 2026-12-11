import type { MatchEvent, Role } from "@rift-legends/contracts";
import type timelines from "../../content/real/timelines.json";

// Measures of plan 45 (#1395): moments of kills, gank kills, plates and grubs.

/** Deaths 15 s or less apart are one moment, as in the pro digest (E0). */
const MOMENT_GAP = 15;
/** 14:00, in seconds of the game. */
const FOURTEEN = 14 * 60;
/** Spans of 5 minutes of K66 that lane contests can reach (0–15). */
export const PLATE_SPANS = [0, 5, 10] as const;

const deathSeconds = (events: readonly MatchEvent[]) =>
	events
		.flatMap((e) =>
			e.kills.map((k) => (e.minute - 1) * 60 + e.second + (k.fightSecond ?? 0)),
		)
		.sort((a, b) => a - b);

/** The moments of a game, each with its first second and its deaths. */
export function moments(events: readonly MatchEvent[]) {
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

/** What plan 45 measures of one game; `roles` gives each player's role. */
export function varietyOf(
	events: readonly MatchEvent[],
	roles: ReadonlyMap<string, Role>,
) {
	const all = moments(events);
	const early = all.filter((m) => m.start < FOURTEEN);
	const late = all.filter((m) => m.start >= FOURTEEN);
	const grubs = events.find((e) => e.kind === "grub")?.grubs;
	const plates = PLATE_SPANS.map((from) =>
		events
			.filter((e) => {
				const at = (e.minute - 1) * 60 + e.second;
				return at >= from * 60 && at < (from + 5) * 60;
			})
			.reduce(
				(sum, e) => sum + (e.plates ? e.plates.blue + e.plates.red : 0),
				0,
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
		plates,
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
		...PLATE_SPANS.map((from, i) => [
			`K66 plates from minute ${from}`,
			mean((v) => v.plates[i] ?? 0),
			((pro.plates.spans[i]?.plates100 ?? 0) / 100).toFixed(2),
		]),
		[
			"K67 grubs sweep / split / none, %",
			`${share("sweep")} / ${share("split")} / ${share("none")}`,
			`${pro.grubs.sweepBp / 100} / ${pro.grubs.splitBp / 100} / ${pro.grubs.noneBp / 100}`,
		],
	];
}
