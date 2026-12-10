/**
 * The per-participant detail of a Riot timeline that last season's player
 * stats need (plan 42, D1 to D4; #1329). Participants 1-5 are blue, 6-10
 * red. Only counts and totals are kept: no names, ids or events.
 */

/** Total gold, CS (minions and jungle camps) and experience at a frame. */
export type Mark = [gold: number, cs: number, xp: number];

export interface PlayerDetail {
	/** Each participant at the first frame at or after 10:00; null if the game ended before. */
	at10: Mark[] | null;
	/** The same at 15:00. */
	at15: Mark[] | null;
	/** Each participant's `totalDamageTaken` in the last frame; null if a frame lacks it. */
	damageTaken: number[] | null;
	/** Each participant's CS (minions and jungle) in the last frame, to check who played where. */
	csEnd: number[] | null;
	/** Each participant's `[wards placed, wards cleared, control wards placed]`. */
	wards: [number, number, number][];
	/** Each participant's kills without assistants. */
	soloKills: number[];
	/** The first kill: its killer (null for an execution) and assistants. */
	firstBlood: { killer: number | null; assists: number[] } | null;
}

export function emptyPlayers(): PlayerDetail {
	return {
		at10: null,
		at15: null,
		damageTaken: null,
		csEnd: null,
		wards: Array.from({ length: 10 }, () => [0, 0, 0]),
		soloKills: Array.from({ length: 10 }, () => 0),
		firstBlood: null,
	};
}

interface Frame {
	timestamp?: unknown;
	participantFrames?: Record<string, Record<string, unknown> | undefined>;
	events?: unknown;
}

interface RawEvent {
	type?: string;
	timestamp?: unknown;
	creatorId?: unknown;
	killerId?: unknown;
	victimId?: unknown;
	wardType?: unknown;
	assistingParticipantIds?: unknown;
}

const isParticipant = (value: unknown): value is number =>
	typeof value === "number" &&
	Number.isInteger(value) &&
	value >= 1 &&
	value <= 10;

/** Each participant's value of `read`, or null when one is not a whole number. */
function perParticipant<T>(
	frame: Frame | undefined,
	read: (stats: Record<string, unknown>) => T | undefined,
): T[] | null {
	const values: T[] = [];
	for (let pid = 1; pid <= 10; pid++) {
		const stats = frame?.participantFrames?.[String(pid)];
		const value = stats && read(stats);
		if (value === undefined) return null;
		values.push(value);
	}
	return values;
}

/** Ward types that count; Teemo's mushrooms and `UNDEFINED` do not. */
const wardTypes = new Set([
	"YELLOW_TRINKET",
	"SIGHT_WARD",
	"CONTROL_WARD",
	"BLUE_TRINKET",
]);

const whole = (value: unknown) =>
	Number.isSafeInteger(value) ? (value as number) : undefined;

function markAt(frames: readonly Frame[], second: number): Mark[] | null {
	const frame = frames.find(
		(entry) =>
			typeof entry?.timestamp === "number" && entry.timestamp >= second * 1000,
	);
	return perParticipant(frame, (stats): Mark | undefined => {
		const gold = whole(stats.totalGold);
		const minions = whole(stats.minionsKilled);
		const jungle = whole(stats.jungleMinionsKilled);
		const xp = whole(stats.xp);
		if (gold === undefined || minions === undefined || jungle === undefined)
			return;
		return xp === undefined ? undefined : [gold, minions + jungle, xp];
	});
}

/** Reduces the frames of a Riot v5 timeline to its per-participant detail. */
export function digestPlayers(frames: readonly Frame[]): PlayerDetail {
	const detail = emptyPlayers();
	detail.at10 = markAt(frames, 10 * 60);
	detail.at15 = markAt(frames, 15 * 60);
	detail.damageTaken = perParticipant(frames.at(-1), (stats) =>
		whole(
			(stats.damageStats as { totalDamageTaken?: unknown } | undefined)
				?.totalDamageTaken,
		),
	);
	/** Kind 0 is placed, 1 cleared and 2 control wards placed. */
	const countWard = (pid: number, kind: 0 | 1 | 2) => {
		const wards = detail.wards[pid - 1];
		if (wards) wards[kind]++;
	};
	detail.csEnd = perParticipant(frames.at(-1), (stats) => {
		const minions = whole(stats.minionsKilled);
		const jungle = whole(stats.jungleMinionsKilled);
		return minions === undefined || jungle === undefined
			? undefined
			: minions + jungle;
	});
	let firstSecond = Number.POSITIVE_INFINITY;
	for (const frame of frames) {
		const events = Array.isArray(frame?.events) ? frame.events : [];
		for (const event of events as RawEvent[]) {
			const ward =
				typeof event.wardType === "string" && wardTypes.has(event.wardType);
			if (
				event.type === "WARD_PLACED" &&
				ward &&
				isParticipant(event.creatorId)
			) {
				countWard(event.creatorId, 0);
				if (event.wardType === "CONTROL_WARD") countWard(event.creatorId, 2);
			} else if (
				event.type === "WARD_KILL" &&
				ward &&
				isParticipant(event.killerId)
			) {
				countWard(event.killerId, 1);
			} else if (
				event.type === "CHAMPION_KILL" &&
				isParticipant(event.victimId)
			) {
				const killer = isParticipant(event.killerId) ? event.killerId : null;
				const assists = Array.isArray(event.assistingParticipantIds)
					? event.assistingParticipantIds.filter(isParticipant)
					: [];
				if (killer !== null && !assists.length)
					detail.soloKills[killer - 1] =
						(detail.soloKills[killer - 1] ?? 0) + 1;
				const second =
					typeof event.timestamp === "number" ? event.timestamp : 0;
				if (second < firstSecond) {
					firstSecond = second;
					detail.firstBlood = { killer, assists };
				}
			}
		}
	}
	return detail;
}
