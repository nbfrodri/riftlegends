import { SearchSelect } from "@rift-legends/ui-kit/components/search-select";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EstimatedMark } from "../estimated-mark";
import { ATTRIBUTE_FLOOR } from "./card/chart";
import { findLit, useLit } from "./card/lit";
import { compareItem } from "./card/person-card";
import { PersonCrest } from "./card/person-photo";
import { linesOf, type StatChoice, useCardStats } from "./card/use-card-stats";
import { Wheel } from "./card/wheel";
import {
	areaWheel,
	comparisonColumn,
	comparisonGroups,
} from "./comparison-groups";
import {
	ComparisonDetail,
	FirstPlayer,
	PlayerHead,
} from "./comparison-players";
import type { DatabasePlayer } from "./database-filters";
import { compareOptions, useOwnPlayers } from "./player-dialog";
import { StatSeasonSelect } from "./stat-season-select";
import { useStatText } from "./stat-text";
import { StatsError } from "./stats-error";
import type { StatsSource } from "./stats-queries";

export function DatabaseCompare({
	players,
	start,
	source,
}: {
	players: readonly DatabasePlayer[];
	start: { id: string; choice: StatChoice } | undefined;
	source: StatsSource;
}) {
	const { t } = useTranslation();
	const [ids, setIds] = useState<string[]>(start ? [start.id] : []);
	const picker = useRef<HTMLDivElement>(null);
	const fourth = useRef<HTMLButtonElement>(null);
	const previous = useRef(ids);
	useLayoutEffect(() => {
		if (previous.current === ids) return;
		previous.current = ids;
		const target =
			ids.length === 4
				? fourth.current
				: picker.current?.querySelector<HTMLButtonElement>("button");
		target?.focus();
	}, [ids]);
	const selected = ids.flatMap((id) => players.filter((p) => p.id === id));
	const first = selected[0];
	const others = useMemo(
		() => players.filter((p) => !ids.includes(p.id)),
		[players, ids],
	);
	const own = useOwnPlayers(first, others);
	const choices = useMemo(() => {
		if (!first)
			return {
				groups: [{ items: others.map(compareItem) }],
				suggestions: undefined,
			};
		const options = compareOptions(first, others, [], own, t);
		return {
			groups: options.groups,
			suggestions: options.suggestions.slice(1),
		};
	}, [first, others, own, t]);
	const add = ids.length < 4 && (
		<div ref={picker} className="flex items-center gap-2 text-[14px]">
			{ids.length === 1 && <span>{t("compare.more")}</span>}
			<SearchSelect
				key={ids.join(",")}
				label={t("compare.add")}
				searchLabel={t("playerRadar.search")}
				empty={t("database.filters.noMatch")}
				{...choices}
				value=""
				onChange={(id) => id && !ids.includes(id) && setIds([...ids, id])}
				className="w-48 before:content-[attr(aria-label)]"
			/>
		</div>
	);
	if (!first)
		return (
			<>
				<div className="flex items-center justify-between">
					<h2 className="font-bold">{t("playerRadar.best")}</h2>
					{add}
				</div>
				<FirstPlayer players={players} onPick={(id) => setIds([id])} />
			</>
		);
	return (
		<Comparison
			source={source}
			selected={selected}
			fourth={fourth}
			first={first}
			initial={start?.id === first.id ? start.choice : undefined}
			add={add}
			remove={(id) => setIds(ids.filter((other) => other !== id))}
		/>
	);
}

function Comparison({
	selected,
	fourth,
	source,
	first,
	initial,
	add,
	remove,
}: {
	selected: DatabasePlayer[];
	fourth: React.RefObject<HTMLButtonElement | null>;
	source: StatsSource;
	first: DatabasePlayer;
	initial: StatChoice | undefined;
	add: React.ReactNode;
	remove: (id: string) => void;
}) {
	const { t, i18n } = useTranslation();
	const [view, setView] = useState<"stats" | "attributes">("stats");
	const [season, setSeason] = useState(initial?.season);
	const [lit, setLit] = useLit();
	const stats = view === "stats";
	const extra = useMemo(() => selected.slice(2).map((p) => p.id), [selected]);
	const data = useCardStats(
		source,
		first.id,
		selected[1]?.id,
		{ season, line: initial?.season === season ? initial?.line : undefined },
		extra,
	);
	const text = useStatText(data.season);
	const columns = useMemo(
		() =>
			selected.map((player) =>
				comparisonColumn(
					player,
					stats,
					player.id === first.id
						? data.line
						: linesOf(data.allLines, player.id)[0],
					data.season,
					text,
					t,
					!data.ready || !data.ids.includes(player.id),
				),
			),
		[
			selected,
			first,
			data.ready,
			data.ids,
			data.line,
			data.allLines,
			data.season,
			stats,
			text,
			t,
		],
	);
	const groups = useMemo(
		() => comparisonGroups(columns, stats, t),
		[columns, stats, t],
	);
	const names = selected.map((p) => p.handle);
	const handles = new Intl.ListFormat(i18n.language).format(names);
	const areas = useMemo(
		() => areaWheel(groups, columns, t),
		[groups, columns, t],
	);
	const row =
		lit?.by === "list" && !lit.group ? findLit(groups, lit) : undefined;
	const wheelLit = lit && { key: row?.group.key ?? lit.key, by: lit.by };
	const active = row?.item ?? findLit(areas, wheelLit)?.item;
	const label = stats
		? t("database.card.stats")
		: t("database.card.attributes");
	return (
		<>
			<div className="flex flex-wrap items-center gap-4 text-[14px]">
				<SegmentedControl
					label={t("database.card.view")}
					options={[
						{ value: "stats", label: t("database.card.stats") },
						{ value: "attributes", label: t("database.card.attributes") },
					]}
					value={view}
					onChange={setView}
				/>
				{stats && <StatSeasonSelect {...data} onChange={setSeason} />}
				{add}
			</div>
			{stats && data.failure ? (
				<StatsError {...data.failure} />
			) : (
				<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_34%] grid-rows-[minmax(0,1fr)] gap-4">
					<div className="scroll-edge min-h-0 overflow-y-auto bg-panel">
						<table
							aria-label={t("database.tab.compare")}
							className="w-full table-fixed text-center text-[14px] tabular-nums"
						>
							<thead className="sticky top-0 z-10 bg-surface">
								<tr>
									<th className="w-[132px]">{label}</th>
									{columns.map((col, index) => (
										<PlayerHead
											key={col.player.id}
											column={col}
											button={index === 3 ? fourth : null}
											league={col.line && text.league(col.line.league)}
											index={index}
											remove={(id) => {
												if (id === first.id && data.seasonKnown)
													setSeason(season ?? data.season);
												remove(id);
											}}
										/>
									))}
								</tr>
							</thead>
							{groups.map((group) => (
								<tbody key={group.key}>
									<tr
										onPointerMove={() =>
											setLit({ key: group.key, by: "list", group: true })
										}
										onPointerLeave={() => setLit(null)}
									>
										<th
											colSpan={columns.length + 1}
											className="bg-surface px-3 py-1 text-left text-muted"
										>
											{group.name}
										</th>
									</tr>
									{group.items.map((item) => (
										<tr
											key={item.key}
											className={cn("h-8", active === item && "bg-line/50")}
											onPointerMove={() =>
												setLit({ key: item.key, by: "list" })
											}
											onPointerLeave={() => setLit(null)}
										>
											<th scope="row" className="px-3 text-left font-medium">
												<Tooltip
													focusable
													heading={item.full}
													content={item.what}
												>
													<span>{item.name}</span>
												</Tooltip>
											</th>
											{item.series?.map((cell) => (
												<td
													key={cell.color}
													aria-label={
														cell.best
															? `${cell.detail} ${t("compare.best")}`
															: cell.detail
													}
													className={cn(
														"relative",
														cell.best && "bg-action/20 font-bold",
													)}
												>
													<Tooltip content={cell.detail}>
														<span className="relative">
															{cell.figure}
															{cell.estimated && <EstimatedMark />}
														</span>
													</Tooltip>
													{cell.value !== null && (
														<span
															aria-hidden="true"
															className="absolute inset-x-2 bottom-0.5 h-[3px] bg-line"
														>
															<span
																data-bar=""
																className="block h-full"
																style={{
																	width: `${cell.value}%`,
																	backgroundColor: cell.color,
																}}
															/>
														</span>
													)}
													{cell.best && (
														<span className="sr-only">
															{" "}
															{t("compare.best")}
														</span>
													)}
												</td>
											))}
										</tr>
									))}
								</tbody>
							))}
						</table>
					</div>
					{groups.length > 0 && (
						<div className="flex min-h-0 flex-col justify-center">
							<div className="min-h-0 max-h-[75%] flex-1">
								<Wheel
									groups={areas}
									label={label}
									mode="plain"
									names={names}
									reading={t(
										stats ? "stats.radar.label" : "playerRadar.label",
										{ handles },
									)}
									floor={stats ? 0 : ATTRIBUTE_FLOOR}
									lit={wheelLit}
									onLight={setLit}
									hub={
										<div className="grid grid-cols-2 gap-2">
											{columns.map(({ player }) => (
												<PersonCrest
													key={player.id}
													person={player}
													className="size-7"
												/>
											))}
										</div>
									}
								/>
							</div>
							<ComparisonDetail active={active} selected={selected} />
						</div>
					)}
				</div>
			)}
		</>
	);
}
