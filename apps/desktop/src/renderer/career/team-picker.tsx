import type {
	BoardObjective,
	CareerTeams,
	CoreError,
} from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { competitionLogoId, competitionName } from "../competition/names";
import { TeamCrest } from "../draft/team-crest";

type League = CareerTeams["leagues"][number];
type Team = League["teams"][number];
type Placement = Extract<BoardObjective, { kind: "placement" }>;

/**
 * What a team's board expects, in one sentence (plan 14, E2): the target of
 * each split, grouped when splits share it, and the internationals to reach.
 */
function useBoardSentence() {
	const { t, i18n } = useTranslation();
	const list = (items: string[], type: "conjunction" | "disjunction") =>
		new Intl.ListFormat(i18n.language, { type }).format(items);
	return (objectives: readonly BoardObjective[]) => {
		const placements = objectives.filter(
			(objective): objective is Placement => objective.kind === "placement",
		);
		const targets = [...new Set(placements.map(({ target }) => target))];
		const goals = targets.map((target) => {
			const text = t(`career.picker.target.${target}`);
			const splits = placements
				.filter((objective) => objective.target === target)
				.flatMap(({ split }) => (split ? [split] : []));
			if (!splits.length)
				return t("career.picker.scope.league", { target: text });
			if (targets.length === 1)
				return t("career.picker.scope.every", { target: text });
			return t("career.picker.scope.some", {
				target: text,
				splits: list(
					splits.map((split) => t(`competition.split.${split}`)),
					"conjunction",
				),
			});
		});
		for (const objective of objectives)
			if (objective.kind === "qualify")
				goals.push(
					t("career.picker.qualify", {
						events: list(
							objective.to.map((id) => competitionName(t, id)),
							"disjunction",
						),
					}),
				);
		return t("career.picker.expects", { goals: list(goals, "conjunction") });
	};
}

/**
 * The team picker of «Nueva carrera» (plan 14, E2 and E3): the leagues of
 * `career.teams` with their logo, the teams of the chosen league by rank and
 * what the chosen team's board expects. Native radios, so the arrow keys move
 * within each group. `error` is what `career.create` answered: a team it does
 * not know shows next to the teams.
 */
export function TeamPicker(props: {
	leagues: readonly League[];
	value: string | null;
	onChange: (team: string) => void;
	error?: CoreError | null | undefined;
}) {
	const { t } = useTranslation();
	const boardSentence = useBoardSentence();
	const name = useId();
	const errorId = useId();
	const { leagues, value } = props;
	const ofValue = leagues.find(({ teams }) =>
		teams.some(({ id }) => id === value),
	);
	const [chosen, setChosen] = useState(ofValue?.id ?? leagues[0]?.id);
	const league = leagues.find(({ id }) => id === chosen) ?? leagues[0];
	const team = leagues
		.flatMap(({ teams }) => teams)
		.find(({ id }) => id === value);
	const invalid = props.error?.code === "invalid-format";
	const leagueName = (id: string) => competitionName(t, id);

	return (
		<div className="flex flex-col gap-3">
			<SegmentedControl
				label={t("career.picker.league")}
				// Framed, not filled: the league logos keep their colours (#1008).
				selection="outline"
				value={league?.id ?? ""}
				onChange={(id) => {
					setChosen(id);
					const first = leagues.find((option) => option.id === id)?.teams[0];
					if (first) props.onChange(first.id);
				}}
				options={leagues.map(({ id }) => ({
					value: id,
					label: (
						<span className="flex items-center gap-2">
							<span aria-hidden="true">
								<LeagueLogo
									id={competitionLogoId(id)}
									name={leagueName(id)}
									className="size-5"
								/>
							</span>
							{leagueName(id)}
						</span>
					),
				}))}
			/>
			{league && (
				<div
					role="radiogroup"
					aria-label={t("career.picker.teams", {
						league: leagueName(league.id),
					})}
					aria-describedby={invalid ? errorId : undefined}
					className="grid grid-cols-2 gap-1"
				>
					{league.teams.map((option) => (
						<TeamOption
							key={option.id}
							name={name}
							team={option}
							checked={option.id === value}
							onChange={props.onChange}
						/>
					))}
				</div>
			)}
			{invalid && (
				<p id={errorId} className="text-[13px] text-bad">
					{t("career.picker.invalidTeam")}
				</p>
			)}
			<section
				aria-label={t("career.picker.board")}
				aria-live="polite"
				className="flex min-h-[72px] items-center gap-3 border border-line bg-panel px-3 py-2"
			>
				{team && (
					<>
						<TeamCrest id={team.id} name={team.name} className="size-12" />
						<div className="min-w-0">
							<p className="font-bold font-display text-lg leading-tight">
								{team.name}
							</p>
							<p className="text-muted">{boardSentence(team.objectives)}</p>
						</div>
					</>
				)}
			</section>
		</div>
	);
}

function TeamOption(props: {
	name: string;
	team: Team;
	checked: boolean;
	onChange: (team: string) => void;
}) {
	const { team } = props;
	return (
		<label className="press relative cursor-pointer">
			<input
				type="radio"
				name={props.name}
				value={team.id}
				checked={props.checked}
				onChange={() => props.onChange(team.id)}
				className="peer absolute size-px opacity-0"
			/>
			<span className="flex items-center gap-2 border border-line px-2 py-1 peer-checked:border-action peer-checked:bg-surface peer-not-checked:hover:bg-surface peer-focus-visible:outline-2 peer-focus-visible:outline-action peer-focus-visible:outline-offset-2">
				<span
					aria-hidden="true"
					className="w-5 shrink-0 text-right text-muted tabular-nums"
				>
					{team.leagueRank}
				</span>
				<TeamCrest id={team.id} name={team.name} className="size-7 shrink-0" />
				<span className="min-w-0">{team.name}</span>
			</span>
		</label>
	);
}
