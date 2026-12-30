import type { NewsTemplate, NewsValues } from "@rift-legends/contracts";
import type { NewsFact, NewsWeek } from "./read";
import { type NewsSource, type PlayerId, toTeam } from "./story";

// The news of how the user's decisions end (plan 55, §5; #2090): a promise, a
// bet or a question that came to nothing.

type Settled = Extract<NewsFact, { type: "dilemma.settled" }>;

const ENDS: Readonly<
	Record<Exclude<Settled["outcome"], "void">, NewsTemplate>
> = {
	kept: "decisionKept",
	broken: "decisionBroken",
	won: "decisionWon",
	lost: "decisionLost",
};
const REASONS: Readonly<Record<NonNullable<Settled["reason"]>, NewsTemplate>> =
	{
		clubLeft: "decisionLeft",
		sacked: "decisionSacked",
		personLeft: "decisionGone",
	};

const templateOf = ({ outcome, reason = "personLeft" }: Settled) =>
	outcome === "void" ? REASONS[reason] : ENDS[outcome];

/** The money its end moved: the lines right after its fact. */
function amountsOf({ year, facts }: NewsWeek, { id, position }: Settled) {
	const lines = facts("finance.adjusted").filter(
		(line) => line.dilemma === id && line.position > position,
	);
	return lines
		.filter((line, at) => line.position === position + at + 1)
		.map(({ kind, season, amount }) => ({
			...{ kind, amount },
			season: season === year ? ("this" as const) : ("next" as const),
		}));
}

export const decisions: NewsSource = {
	facts: ["dilemma.settled", "finance.adjusted"],
	tell: (week) =>
		week.facts("dilemma.settled").map((fact) => {
			const { id, team, situation, on, person, outcome } = fact;
			const values: NewsValues = {
				...{ club: team as NewsValues["club"], decision: situation },
				...(on && { pledge: on }),
				...(person !== undefined && { player: person as PlayerId }),
			};
			return {
				...{ class: "decision", template: templateOf(fact), values },
				...{ position: fact.position, day: fact.day },
				...{ event: `decision:${id}`, importance: 2, own: true },
				link: toTeam(team),
				figure: () => ({
					...{ kind: "outcome", outcome },
					amounts: amountsOf(week, fact),
				}),
			};
		}),
};
