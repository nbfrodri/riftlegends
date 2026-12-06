import {
	type CareerPlayerRecords,
	CONTRACT_VERSION,
	type PickRecordsView,
} from "@rift-legends/contracts";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { useCoreQuery } from "../core";

// The record of each champion in the current competition, and of each player
// with it, on the rows of Roles in a season series (#763).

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

/** The career record of each player with each champion, by player and champion. */
export type CareerRecords = ReadonlyMap<string, WinLoss>;

export const careerRecordsFrom = (rows: CareerPlayerRecords): CareerRecords =>
	new Map(
		rows.map(({ player, champion, ...wl }) => [
			playerKey(player, champion),
			wl,
		]),
	);

/** The career record of a player with a champion; `null` without games, never a 0-0. */
export function careerOf(
	records: CareerRecords | null,
	player: string | undefined,
	champion: string,
): WinLoss | null {
	const line = player ? records?.get(playerKey(player, champion)) : null;
	return line && line.won + line.lost > 0 ? line : null;
}

const recorded = (fact: CoreFact) => fact.type === "competition.seriesRecorded";

/** The records of `series`' competition; `null` outside a season (the quick draft). */
export function usePickRecords(
	sessionId: number,
	series: string | null,
): PickRecords | null {
	const query = useCoreQuery(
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

const played = (fact: CoreFact) => fact.type === "match.ended";

/**
 * The career records of `players`, in a career only (#764); `null` elsewhere
 * (the quick draft, a tournament) and while they load.
 */
export function useCareerRecords(
	sessionId: number,
	career: boolean,
	players: readonly string[],
): CareerRecords | null {
	const ids = useMemo(() => [...new Set(players)].sort(), [players]);
	const { data } = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.playerRecords",
			sessionId,
			params: { players: ids },
		},
		{ affectedBy: played, enabled: career && ids.length > 0 },
	);
	return useMemo(
		() => (career && data ? careerRecordsFrom(data) : null),
		[career, data],
	);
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
		record: PickRecord | null,
		career: WinLoss | null,
		names: { champion: string; player: string | undefined },
	) => {
		const results = ({ won, lost }: WinLoss) => ({
			wins: t("draft.roles.record.wins", { count: won }),
			losses: t("draft.roles.record.losses", { count: lost }),
		});
		const spoken = (key: string, { player }: { player: WinLoss }) =>
			t(key, {
				champion: names.champion,
				player: names.player,
				...results(player),
				percent: rate(player),
			});
		return [
			record &&
				t("draft.roles.record.spokenChampion", {
					champion: names.champion,
					percent: rate(record.champion),
					...results(record.champion),
				}),
			record?.player &&
				names.player &&
				spoken("draft.roles.record.spokenPlayer", { player: record.player }),
			career &&
				names.player &&
				spoken("draft.roles.record.spokenCareer", { player: career }),
		]
			.filter(Boolean)
			.join(" ");
	};
}

/**
 * The figures of a row of Roles (#763): short labels and the numbers, no
 * names (the row already shows them). Hidden from the screen reader, which
 * reads the row's sentence instead.
 */
export function PickRecordFigures({
	record,
	career,
	sentence,
}: {
	record: PickRecord | null;
	career: WinLoss | null;
	sentence: string;
}) {
	const { t, score, rate } = useFormat();
	return (
		<>
			<span className="sr-only">{sentence}</span>
			<div
				data-pick-record
				aria-hidden="true"
				className="grid shrink-0 justify-items-end gap-0.5 text-xs leading-tight tabular-nums"
			>
				{record && (
					<span className="flex items-baseline gap-1">
						<span className="text-muted">
							{t("draft.roles.record.champion")}
						</span>
						<strong className="font-semibold">
							{`${score(record.champion)}, ${rate(record.champion)}`}
						</strong>
					</span>
				)}
				{record?.player && (
					<span className="flex items-baseline gap-1">
						<span className="text-muted">{t("draft.roles.record.player")}</span>
						<strong className="font-semibold">{score(record.player)}</strong>
					</span>
				)}
				{career && (
					<span className="flex items-baseline gap-1">
						<span className="text-muted">{t("draft.roles.record.career")}</span>
						<strong className="font-semibold">
							{`${score(career)}, ${rate(career)}`}
						</strong>
					</span>
				)}
			</div>
		</>
	);
}
