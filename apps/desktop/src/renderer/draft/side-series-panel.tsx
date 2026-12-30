import type { MatchPreview, Side } from "@rift-legends/contracts";
import { MousePointer2 } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { TeamPressure } from "./match-preview";
import type { GameResult } from "./result-data";
import { teamName, useDraftSession } from "./session";
import type { SeriesRules } from "./session-facts";
import { NamedCrest } from "./team-crest";

const SIDES = ["blue", "red"] as const;
const cell = "px-2 py-1";

type MapSides = Record<Side, string> & { game: number; winner?: string };

/** The team on each side of a map, with its win and whether it chose the side. */
function SideCells({
	map,
	first,
}: {
	map: MapSides;
	first?: string | undefined;
}) {
	const { t } = useTranslation();
	const { options, sideChoosers } = useDraftSession();
	return SIDES.map((side) => {
		const team = map[side];
		const name = teamName(options, team);
		return (
			<td key={side} className={cell}>
				<span className="flex min-w-0 flex-col items-start gap-0.5">
					<span className="flex items-center gap-1.5">
						<NamedCrest id={team} name={name} className="h-5 w-7" />
						{sideChoosers[map.game] === team && (
							<MousePointer2
								role="img"
								aria-label={t("draft.side.choseSide")}
								className="size-3.5 shrink-0 text-muted"
							/>
						)}
					</span>
					{first && (
						<span className="whitespace-nowrap text-[0.8em] text-muted">
							{t(team === first ? "draft.side.first" : "draft.side.last")}
						</span>
					)}
				</span>
			</td>
		);
	});
}

/** What weighs on each team in this game, side by side (#2229). */
export function SeriesPressure({
	preview,
	teams,
}: {
	preview: MatchPreview | null | undefined;
	teams: readonly string[];
}) {
	const { options } = useDraftSession();
	if (!preview) return null;
	return (
		<div className="mt-auto flex items-start justify-center gap-2 empty:hidden">
			{teams.map((id) => {
				const team = preview.teams.find((w) => w.id === id);
				return (
					team && (
						<TeamPressure
							key={id}
							stage={preview.stage}
							team={team}
							crest={
								<NamedCrest
									id={id}
									name={teamName(options, id)}
									className="h-5 w-7 short:h-4"
								/>
							}
						/>
					)
				);
			})}
		</div>
	);
}

/**
 * The series so far: its rules, then each map with the team on each side, who
 * chose it and who won. The current map closes the table.
 */
export function SideSeriesPanel(props: {
	rules: SeriesRules;
	games: readonly GameResult[];
	/** At the bottom of the panel. */
	children?: ReactNode;
}) {
	const { t } = useTranslation();
	const { view, firstPickers, options } = useDraftSession();
	const id = useId();
	if (!view) return null;
	const { rules, games } = props;
	const taken = view.choices.find(
		({ choice }) => choice === "blue" || choice === "red",
	);
	const rival = taken?.team === view.blue.team ? view.red.team : view.blue.team;
	const current =
		view.phase !== "side"
			? { blue: view.blue.team, red: view.red.team }
			: taken
				? {
						blue: taken.choice === "blue" ? taken.team : rival,
						red: taken.choice === "red" ? taken.team : rival,
					}
				: null;
	return (
		<section
			aria-labelledby={id}
			className="flex min-h-0 min-w-0 flex-col gap-3 bg-panel p-4 text-[clamp(14px,0.95vw,19px)] short:gap-2 short:p-3"
		>
			<div className="flex flex-wrap items-baseline justify-between gap-x-3">
				<h2
					id={id}
					className="font-bold font-display text-[clamp(18px,1.3vw,28px)] tracking-heading"
				>
					{t("draft.side.series")}
				</h2>
				<b>{t(`draft.setup.format.${rules.format}`)}</b>
			</div>
			<p className="flex gap-2">
				<span className="text-muted">{t("draft.setup.fearless")}</span>
				<b>{t(`draft.setup.fearless.${rules.fearless}`)}</b>
			</p>
			<table
				aria-label={t("draft.result.recap.name")}
				className="w-full table-fixed text-left tabular-nums leading-[1.45]"
			>
				<thead>
					<tr className="text-muted">
						<th scope="col" className={`w-[22%] font-medium ${cell}`}>
							{t("draft.result.recap.map")}
						</th>
						<th scope="col" className={`text-side-blue ${cell}`}>
							{t("draft.side.column.blue")}
						</th>
						<th scope="col" className={`text-side-red ${cell}`}>
							{t("draft.side.column.red")}
						</th>
						<th scope="col" className={`font-medium ${cell}`}>
							{t("draft.result.recap.winner")}
						</th>
					</tr>
				</thead>
				<tbody>
					{games.map((map) => (
						<tr key={map.game} className="border-line border-t">
							<th scope="row" className={`font-medium text-muted ${cell}`}>
								{t("draft.score.game", { game: map.game })}
							</th>
							<SideCells map={map} first={firstPickers[map.game]} />
							<td className={cell}>
								<NamedCrest
									id={map.winner}
									name={teamName(options, map.winner)}
									className="h-5 w-7"
								/>
							</td>
						</tr>
					))}
					<tr aria-current="step" className="border-line border-t bg-surface">
						<th scope="row" className={`font-bold ${cell}`}>
							{t("draft.score.game", { game: view.game })}
						</th>
						{!current ? (
							<td colSpan={2} className={`text-muted ${cell}`}>
								{t("draft.side.pending")}
							</td>
						) : (
							<SideCells
								map={{
									game: view.game,
									...current,
								}}
								first={firstPickers[view.game]}
							/>
						)}
						<td className={cell} />
					</tr>
				</tbody>
			</table>
			{games.length > 0 && (
				<p className="flex flex-wrap items-center gap-x-4 text-[13px] text-muted">
					<span className="inline-flex items-center gap-1.5">
						<MousePointer2 aria-hidden="true" className="size-3.5" />
						{t("draft.side.choseSide")}
					</span>
				</p>
			)}
			{props.children}
		</section>
	);
}
