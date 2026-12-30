import { CONTRACT_VERSION, type OpenPromise } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Clock } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useCoreQuery } from "../../core";
import { PersonFace } from "../../database/card/person-photo";
import { TeamCrest } from "../../draft/team-crest";
import { useUntil } from "../../market/window-text";
import { useMoney } from "../../money";
import { percent } from "../board-trust";
import { useSeasonYear } from "../career-session";
import { type Stake, usePledge, useStakes } from "../decision/stakes";
import { capitalize } from "../objective-text";
import { Share } from "./drawing-parts";
import { useCast } from "./news-data";

// «Tus promesas» (plan 55, P1; #2090): what the user has promised or bet,
// what each end brings, how it goes and until when.

export const usePromises = (session: number) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.promises",
			sessionId: session,
			params: {},
		},
		{ affectedBy: () => false },
	);

/** The day it ends or, with a result, what ends it. */
function useEnd() {
	const { t } = useTranslation();
	const until = useUntil(useSeasonYear() ?? 0);
	return ({ day, on }: OpenPromise) => {
		if (day !== null) return until(day);
		const isBet = on.kind === "bet";
		if (isBet && on.on === "nextSeries")
			return t("career.decision.ends.nextSeries");
		return t(
			isBet && on.on === "qualify"
				? "career.decision.ends.season"
				: "career.decision.ends.split",
		);
	};
}

/** How near it is, or how likely. */
function Progress({ on, progress }: OpenPromise) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const bar = "relative h-2 bg-canvas";
	if (on.kind === "bet")
		return (
			<span className="flex items-center gap-2">
				<Share value={on.odds} fill="bg-good" className="h-2 flex-1 bg-bad" />
				<b className="text-[13px] tabular-nums">
					{t("career.trust.percent", { percent: percent(on.odds) })}
				</b>
			</span>
		);
	if (!progress) return null;
	const { value, goal } = progress;
	const whole = Math.max(value, goal, 1);
	const isOver = value > goal;
	return (
		<span className="grid gap-1">
			<span aria-hidden="true" className={bar}>
				<i
					className={cn("block h-full", isOver ? "bg-bad" : "bg-good")}
					style={{ width: `${(100 * value) / whole}%` }}
				/>
				<i
					className="absolute -inset-y-1 w-[3px] -translate-x-full bg-text"
					style={{ left: `${(100 * goal) / whole}%` }}
				/>
			</span>
			<span className="text-[13px] text-muted">
				{t("career.decision.wagesNow", {
					value: short(value),
					goal: short(goal),
				})}
			</span>
		</span>
	);
}

/** «+260.000 $», with what it depends on for whoever cannot see its colour. */
const End = ({ figure, when, what, isGain }: Stake) => (
	<span className="whitespace-nowrap">
		<span className="sr-only">{when}: </span>
		<b className={isGain ? "text-good" : "text-bad"}>{figure}</b>
		<span className="sr-only"> {what}</span>
	</span>
);

function Card({ promise, team }: { promise: OpenPromise; team: string }) {
	const cast = useCast();
	const pledgeOf = usePledge();
	const stakesOf = useStakes();
	const endOf = useEnd();
	const { on, kept, broken, person } = promise;
	const { lines } = stakesOf({
		...{ id: promise.dilemma, effects: [] },
		later: { on, kept, broken },
	});
	const ends = lines.filter(({ figure }) => figure !== undefined);
	return (
		<li className="flex min-w-0 bg-panel">
			<span
				aria-hidden="true"
				className="relative grid w-[68px] shrink-0 place-items-center overflow-hidden bg-surface"
			>
				{person === undefined ? (
					<TeamCrest
						id={team}
						name={cast.teamName(team)}
						className="h-9 w-11"
					/>
				) : (
					<PersonFace
						person={cast.person(person, team)}
						kind={cast.isStaff(person) ? "staff" : "player"}
					/>
				)}
			</span>
			<span className="grid min-w-0 flex-1 content-center gap-1.5 px-3 py-2 leading-tight">
				<b className="font-semibold text-[clamp(14px,1.1vw,19px)]">
					{capitalize(pledgeOf(on, person))}
				</b>{" "}
				{ends.length > 0 && (
					<span className="flex flex-wrap gap-x-3 text-[14px]">
						{ends.map((end) => (
							<End {...end} key={end.key} />
						))}
					</span>
				)}{" "}
				<Progress {...promise} />{" "}
				<span className="flex items-center gap-1.5 text-[13px] text-muted">
					<Clock aria-hidden="true" className="size-3.5 shrink-0" />
					{endOf(promise)}
				</span>
			</span>
		</li>
	);
}

export function Promises({
	promises,
	team,
	isNarrow,
}: {
	promises: readonly OpenPromise[];
	team: string;
	/** One over the other. */
	isNarrow: boolean;
}) {
	const { t } = useTranslation();
	const id = useId();
	return (
		<section aria-labelledby={id} className="grid shrink-0 gap-2">
			<h2 id={id} className="font-semibold text-[15px] leading-none">
				{t("career.decision.promises")}
			</h2>
			<ul
				className={cn(
					"grid gap-2",
					!isNarrow && promises.length > 1 && "grid-cols-2",
				)}
			>
				{promises.map((promise) => (
					<Card key={promise.dilemma} promise={promise} team={team} />
				))}
			</ul>
		</section>
	);
}
