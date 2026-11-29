import {
	CONTRACT_VERSION,
	type PickRecordsView,
} from "@rift-legends/contracts";
import { animate } from "motion/mini";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../../shared/bridge";
import { useCoreQuery } from "../../core";
import { pacing } from "../broadcast/pacing";

// The record of a champion in the current competition, shown for a moment on
// the row of its pick when it is locked (#763), as a broadcast does.

interface WinLoss {
	readonly won: number;
	readonly lost: number;
}

export interface PickRecords {
	readonly champions: ReadonlyMap<string, WinLoss>;
	readonly players: ReadonlyMap<string, WinLoss>;
}

export interface PickRecord {
	readonly champion: WinLoss;
	/** `null` when the player has not played the champion in the competition. */
	readonly player: WinLoss | null;
}

const playerKey = (player: string, champion: string) =>
	`${player}\u0000${champion}`;

export const pickRecordsFrom = (view: PickRecordsView): PickRecords => ({
	champions: new Map(
		view.champions.map(({ champion, ...wl }) => [champion, wl]),
	),
	players: new Map(
		view.players.map(({ player, champion, ...wl }) => [
			playerKey(player, champion),
			wl,
		]),
	),
});

/** The record of a pick; `null` without games of the champion, never a 0-0. */
export function recordOf(
	records: PickRecords,
	champion: string,
	player: string | undefined,
): PickRecord | null {
	const own = records.champions.get(champion);
	if (!own || own.won + own.lost === 0) return null;
	const line = player ? records.players.get(playerKey(player, champion)) : null;
	return { champion: own, player: line?.won || line?.lost ? line : null };
}

const recorded = (fact: CoreFact) => fact.type === "competition.seriesRecorded";

/** The records of `series`' competition; `null` outside a season (the quick draft). */
export function usePickRecords(
	sessionId: number,
	series: string | null,
): PickRecords | null {
	const query = useCoreQuery<PickRecordsView>(
		{
			v: CONTRACT_VERSION,
			kind: "competition.pickRecords",
			sessionId,
			params: { series: series ?? "" },
		},
		{ affectedBy: recorded, enabled: series !== null },
	);
	const { data } = query;
	return useMemo(
		() => (series !== null && data ? pickRecordsFrom(data) : null),
		[series, data],
	);
}

/**
 * The rows whose pick has just been locked, oldest first, each for
 * `pacing.pickRecordMs`. Picks already there when the column mounts are not.
 */
export function useFreshPicks(
	picks: readonly string[],
	enabled: boolean,
): readonly number[] {
	const previous = useRef(picks);
	const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
	const [fresh, setFresh] = useState<readonly number[]>([]);
	useEffect(() => {
		const before = previous.current;
		previous.current = picks;
		if (!enabled) return;
		const rows = picks.flatMap((champion, row) =>
			champion && before[row] !== champion ? [row] : [],
		);
		if (rows.length === 0) return;
		setFresh((shown) => [
			...shown.filter((row) => !rows.includes(row)),
			...rows,
		]);
		const timer = setTimeout(() => {
			timers.current.delete(timer);
			setFresh((shown) => shown.filter((row) => !rows.includes(row)));
		}, pacing.pickRecordMs);
		timers.current.add(timer);
	}, [picks, enabled]);
	useEffect(() => {
		const pending = timers.current;
		return () => {
			for (const timer of pending) clearTimeout(timer);
		};
	}, []);
	return fresh;
}

function useFormat() {
	const { t, i18n } = useTranslation();
	return useMemo(() => {
		const percent = new Intl.NumberFormat(i18n.language, {
			style: "percent",
			maximumFractionDigits: 0,
		});
		return {
			t,
			score: ({ won, lost }: WinLoss) => `${won}-${lost}`,
			rate: ({ won, lost }: WinLoss) => percent.format(won / (won + lost)),
		};
	}, [t, i18n.language]);
}

/** The sentence a screen reader hears for the record of a pick. */
export function usePickRecordSentence() {
	const { t, rate } = useFormat();
	return (
		record: PickRecord,
		names: { champion: string; player: string | undefined },
	) => {
		const results = ({ won, lost }: WinLoss) => ({
			wins: t("draft.board.record.wins", { count: won }),
			losses: t("draft.board.record.losses", { count: lost }),
		});
		const champion = t("draft.board.record.spokenChampion", {
			champion: names.champion,
			percent: rate(record.champion),
			...results(record.champion),
		});
		if (!record.player || !names.player) return champion;
		return `${champion} ${t("draft.board.record.spokenPlayer", {
			champion: names.champion,
			player: names.player,
			...results(record.player),
		})}`;
	};
}

/**
 * The visible line: short labels and the numbers, no names (the row already
 * shows them). It sits over the row's art on a dark band, like the pool's tier
 * badges, so it reads over light art and the row never moves; the screen
 * reader hears the column's sentence instead.
 */
export function PickRecordLine({
	record,
	reduced,
}: {
	record: PickRecord;
	reduced: boolean;
}) {
	const { t, score, rate } = useFormat();
	const line = useRef<HTMLSpanElement>(null);
	useLayoutEffect(() => {
		if (reduced || !line.current?.animate) return;
		const fade = pacing.pickRecordFadeMs / pacing.pickRecordMs;
		const shown = animate(
			[line.current],
			{ opacity: [0, 1, 1, 0] },
			{
				duration: pacing.pickRecordMs / 1000,
				times: [0, fade, 1 - fade, 1],
				ease: "linear",
			},
		);
		return () => shown.complete();
	}, [reduced]);
	return (
		<span
			ref={line}
			data-pick-record
			aria-hidden="true"
			className="pointer-events-none absolute right-1 bottom-1 flex items-baseline gap-3 rounded-control bg-panel/85 px-1.5 py-1 text-[11px] text-text leading-none tabular-nums"
		>
			<span className="flex items-baseline gap-1">
				<span className="text-muted">{t("draft.board.record.champion")}</span>
				<strong className="font-semibold">
					{`${score(record.champion)}, ${rate(record.champion)}`}
				</strong>
			</span>
			{record.player && (
				<span className="flex items-baseline gap-1">
					<span className="text-muted">{t("draft.board.record.player")}</span>
					<strong className="font-semibold">{score(record.player)}</strong>
				</span>
			)}
		</span>
	);
}
