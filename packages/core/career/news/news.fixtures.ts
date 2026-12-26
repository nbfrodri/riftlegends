import {
	type CareerNews,
	type NewsWeekRef,
	newsView,
} from "@rift-legends/contracts";
import type { Fact } from "../../server/dispatcher";
import type { Career } from "../career";
import { careerCore, forgeAt } from "../career.fixtures";
import { projectFacts } from "../projections";
import { careerNews } from "./index";
import type { NewsFile } from "./read";

// The news of facts written by hand, over a career that has just started.

/** A new fictional career of Forge's and the facts that made it. */
export function openCareer() {
	const game = careerCore({ fictional: forgeAt() });
	const facts = game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed: 7,
	});
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return { career, facts };
}

/** `facts` with the positions a career would give them. */
export const inPositions = (
	facts: readonly { readonly type: string }[],
): Fact[] => facts.map((fact, position) => ({ ...fact, position }));

/** What the store reads of a career with `facts`. */
export function fileOf(facts: readonly Fact[]): NewsFile {
	const { rows } = projectFacts(null, facts);
	const { weeks, rankingSeries, rankingWeeks } = rows;
	const until = (end = Infinity) => end;
	return {
		newsWeeks: () => weeks,
		newsRows: ({ year, week, position: from }, end, types) => {
			const inWeek = ({ position }: { position: number }) =>
				position >= from && position < until(end);
			const now = rankingWeeks.findIndex(
				(row) => row.year === year && row.week === week && row.place === 1,
			);
			const before = rankingWeeks.slice(0, now).filter((r) => r.place === 1);
			const leader = rankingWeeks[now];
			return {
				facts: facts.filter((f) => inWeek(f) && types.includes(f.type)),
				series: rankingSeries.filter(
					(row) => inWeek(row) && row.score[0] > row.score[1],
				),
				leaders: leader ? [leader, ...before.slice(-1)] : [],
			};
		},
		trajectoryRows: () => rows,
		awardRows: (wanted) => {
			const of = <T extends { year: number }>(all: readonly T[]) =>
				all.filter(({ year }) => year === wanted);
			return {
				honours: of(rows.honours),
				placings: of(rows.placings),
				rosters: of(rows.rosters),
				players: of(rows.players),
				teams: of(rows.teams),
			};
		},
	};
}

/** The news of the week `at`, as the contract admits them. */
export function newsOf(
	career: Career,
	file: NewsFile,
	at?: NewsWeekRef,
): CareerNews | null {
	const news = careerNews(career, file, at);
	return news && newsView.parse(news);
}
