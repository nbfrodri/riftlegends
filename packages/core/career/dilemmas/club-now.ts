import type { BoardObjective } from "@rift-legends/contracts";
import type { RunningSeason } from "../../competition/handlers";
import { splitsOf } from "../../competition/stage-model";
import { leagueFinances } from "../../content/league-finances";
import { limitsLeft } from "../../finance/limits";
import { userBoardView } from "../board-view";
import type { Career } from "../career";
import { clubFinances, seasonWages } from "../market-budget";
import { seasonWindows, windowsOf } from "../market-calendar";
import { dayOf } from "../waiting";
import { calendarDay } from "../weeks";
import type { ClubNow, SplitObjective } from "./shape";

// The user's club as a row of the catalogue reads it (plan 55, §5).

type Placement = Extract<BoardObjective, { kind: "placement" }>;

/** `objective` with the sizes that give it its meaning. */
export function splitObjective(
	{ formats, graph }: Pick<RunningSeason, "formats" | "graph">,
	{ competition, split, target }: Placement,
): SplitObjective {
	const format = formats.find(({ id }) => id === competition);
	const stages = format && new Map(splitsOf(format)).get(split);
	return {
		target,
		playoffs: stages?.at(-1)?.play.size ?? 0,
		teams: [...graph.teams.values()].filter(
			(team) => team.competition === competition,
		).length,
	};
}

/** The objective of the next split to end, if the board still waits for one. */
export const nextObjective = ({
	objectives,
	verdicts,
}: Pick<Career, "objectives" | "verdicts">) =>
	objectives.find(
		(objective): objective is Placement =>
			objective.kind === "placement" &&
			!verdicts.some((verdict) => verdict.objective === objective.id),
	);

export const today = (career: Career, { year }: RunningSeason) =>
	calendarDay(year, dayOf(career.season));

/** The last days of the windows the club has ahead (plan 17, W1). */
function windowCloses(
	season: RunningSeason,
	team: string,
	day: number,
): ClubNow["windowCloses"] {
	const { year } = season;
	const ahead = [year, year + 1].flatMap((of) =>
		windowsOf(seasonWindows({ ...season, year: of }), season, team)
			.map(({ kind, closeDay }) => ({
				...{ kind, of },
				closes: calendarDay(of, closeDay),
			}))
			.filter(({ closes }) => closes >= day),
	);
	const between = ahead.find(
		({ kind, of }) => kind === "between-splits" && of === year,
	);
	return {
		next: ahead[0]?.closes ?? null,
		betweenSplits: between?.closes ?? null,
	};
}

/** `null` for a user without a club, or a club without a budget. */
export function clubNow(
	career: Career,
	odds: ClubNow["odds"] = {},
): ClubNow | null {
	const { team, finances, sacked } = career;
	const { season } = career.season;
	const budget = finances?.clubs.get(team)?.budget;
	const club = season && clubFinances({ career, season }, team);
	if (sacked || !budget || !club) return null;
	const { salaryCap } = leagueFinances(
		season.graph.teams.get(team)?.competition ?? "",
	);
	const objective = nextObjective(career);
	const day = today(career, season);
	return {
		id: team,
		season: season.year,
		day,
		transferBudget: budget.transferBudget.value,
		transfersLeft: limitsLeft(club).transfers,
		wageCap: club.wageCap,
		...(salaryCap !== undefined && { leagueCap: salaryCap }),
		wages: seasonWages(club).value,
		nextSplit: objective ? splitObjective(season, objective) : null,
		inDanger: userBoardView(career)?.inDanger ?? false,
		windowCloses: windowCloses(season, team, day),
		odds,
	};
}
