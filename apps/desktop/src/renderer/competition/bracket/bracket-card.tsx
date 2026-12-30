import type { BracketView } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { useFinish } from "../../careers/history/use-finish";
import { TeamCrest } from "../../draft/team-crest";
import { SeriesCardButton } from "../series-card-button";
import { resultOf, resultStyle } from "../series-result";
import { CARD_H, CARD_W } from "./bracket-layout";

type Match = BracketView["matches"][number];
type Slot = Match["from"][number];

/** A team's full name and, when the content has it, its short one (HLE, T1). */
export interface TeamNames {
	name: string;
	short?: string | undefined;
	league?: string | undefined;
}

export interface SlotText {
	/** The team, or where it will come from while it is not known, in full. */
	name: string;
	/** What the card shows: the short name, or the short origin («Winner SF1»). */
	label: string;
	known: boolean;
	/** A top seed that skipped the first round. */
	bye: boolean;
	place?: string;
	qualification?: string;
	/** League logo for an international seat or the opening draw. */
	league?: string | undefined;
	/** In a group drawn by pots: the team's pot, only for the reading (#648). */
	pot?: number | undefined;
}

export function useQualification(seeds: BracketView["entrySeeds"]) {
	const { t } = useTranslation();
	const finish = useFinish();
	return (id: string) => {
		const seed = seeds?.[id];
		if (!seed) return {};
		const { league, split } = seed;
		const place = finish(seed.place);
		const words = [
			t("competition.bracket.place1"),
			t("competition.bracket.place2"),
			t("competition.bracket.place3"),
			t("competition.bracket.place4"),
		];
		const rank = words[seed.place - 1] ?? place;
		const qualification = league
			? t("competition.bracket.leaguePlace", {
					place: rank,
					league: split
						? t("competition.bracket.leagueSplit", {
								league,
								split: t(`competition.split.${split}`),
							})
						: league,
				})
			: t("competition.bracket.regularPlace", { place: rank });
		return { place, qualification, league };
	};
}

/** The two slots of a series, in the order of `teamA` and `teamB`. */
export function slotTexts(
	match: Match,
	team: (id: string) => TeamNames,
	origin: (slot: Slot, short: boolean) => string,
	/** The teams of the draw, with their pot in a draw by pots, when this is its round. */
	drawn: ReadonlyMap<string, number | undefined> | undefined,
	qualification: ReturnType<typeof useQualification>,
): [SlotText, SlotText] {
	const text = (id: string | null, slot: Slot): SlotText => {
		const entry = id ? team(id) : undefined;
		const league = id && drawn?.has(id) ? entry?.league : undefined;
		const pot = id ? drawn?.get(id) : undefined;
		return {
			name: entry?.name ?? origin(slot, false),
			label: entry?.short ?? entry?.name ?? origin(slot, true),
			known: team !== null,
			bye: slot.kind === "seed" && match.side === "upper" && match.round > 1,
			...(league && { league }),
			...(league && pot !== undefined && { pot }),
			...(id && qualification(id)),
		};
	};
	return [text(match.teamA, match.from[0]), text(match.teamB, match.from[1])];
}

/** One team of a series card: logo, name, score; the winner marked. */
export function TeamRow({
	team,
	slot,
	score,
	result,
}: {
	team: string | null;
	slot: SlotText;
	score: number | undefined;
	result: "won" | "lost" | undefined;
}) {
	const { t } = useTranslation();
	const style = resultStyle(result);
	return (
		<span
			data-result={result}
			className={cn(
				"flex min-w-0 flex-1 items-center text-[13px]",
				slot.place ? "gap-1 px-1.5" : "gap-2 px-2.5",
				style.row,
				!slot.known && "text-muted",
			)}
		>
			{team ? (
				<TeamCrest id={team} name={slot.name} className="size-4 shrink-0" />
			) : (
				<span aria-hidden="true" className="size-4 shrink-0" />
			)}
			<span
				className={cn(
					"flex min-w-0 flex-1 items-center justify-between",
					slot.place ? "flex-wrap gap-x-1 leading-[14px]" : "gap-2",
				)}
			>
				<span className="min-w-0 truncate">{slot.label}</span>
				{(slot.league || slot.place) && (
					<span
						aria-hidden="true"
						className="flex shrink-0 items-center gap-1 font-normal leading-3 text-[11px] text-muted tabular-nums"
					>
						{slot.league && (
							<LeagueLogo
								id={slot.league}
								name={slot.league}
								className="size-3"
							/>
						)}
						{slot.place}
					</span>
				)}
			</span>
			{slot.bye && (
				<span className="shrink-0 rounded-[3px] border border-line px-1 text-[10px] text-muted uppercase leading-4">
					{t("competition.bracket.bye")}
				</span>
			)}
			<span
				data-score
				className={cn("w-4 shrink-0 text-right tabular-nums", style.score)}
			>
				{score ?? ""}
			</span>
		</span>
	);
}

/** Tooltip lines of a series drawn by pots: name, league and pot in columns (#648). */
export function PotLines({ slots }: { slots: [SlotText, SlotText] }) {
	const { t } = useTranslation();
	return (
		<table className="mt-1 border-separate border-spacing-x-3 border-spacing-y-0.5 -mx-3 text-left">
			<tbody>
				{slots.map((slot) => (
					<tr key={slot.name}>
						<td className="whitespace-nowrap">{slot.name}</td>
						<td className="whitespace-nowrap text-muted">
							<span className="flex items-center gap-1.5">
								{slot.league && (
									<LeagueLogo
										id={slot.league}
										name={slot.league}
										className="size-3.5"
									/>
								)}
								{slot.qualification ?? slot.league}
							</span>
						</td>
						<td className="whitespace-nowrap text-muted tabular-nums">
							{slot.pot !== undefined &&
								t("competition.draw.pot", { pot: slot.pot })}
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

/** One series: a box with its two teams, the winner in bold. */
export function BracketCard({
	match,
	slots,
	label,
	x,
	y,
	focusable,
	onOpen,
	onFocus,
	onKeyDown,
	...tooltip
}: {
	match: Match;
	slots: [SlotText, SlotText];
	label: string;
	x: number;
	y: number;
	focusable: boolean;
	onOpen: (() => void) | undefined;
	onFocus: () => void;
	onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
	/** The `data-tooltip*` props of the Caja tooltip that wraps the card. */
} & Record<`data-${string}`, string | undefined>) {
	return (
		<SeriesCardButton
			{...tooltip}
			data-match={match.id}
			label={label}
			focusable={focusable}
			onOpen={onOpen}
			onFocus={onFocus}
			onKeyDown={onKeyDown}
			style={{ left: x, top: y, width: CARD_W, height: CARD_H }}
			className={cn("py-0", match.status === "waiting" && "border-dashed")}
		>
			<TeamRow
				team={match.teamA}
				slot={slots[0]}
				score={match.score?.[0]}
				result={resultOf(match.winner, match.teamA)}
			/>
			<TeamRow
				team={match.teamB}
				slot={slots[1]}
				score={match.score?.[1]}
				result={resultOf(match.winner, match.teamB)}
			/>
		</SeriesCardButton>
	);
}
