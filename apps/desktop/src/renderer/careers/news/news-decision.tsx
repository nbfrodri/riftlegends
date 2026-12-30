import type { DilemmaOption, OpenDilemma } from "@rift-legends/contracts";
import { dilemmaName } from "@rift-legends/i18n";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../../draft/team-crest";
import { useSeasonYear } from "../career-session";
import {
	ClosedDecision,
	isForNews,
	OpenDecision,
	useOpenDecision,
} from "../decision/decision";
import { useCast } from "./news-data";

// The decision that the press or the fans ask for, in the place of the main
// story (plan 55, U2; #2090).

interface Answered {
	readonly question: OpenDilemma;
	readonly option: DilemmaOption | null;
}

/** Its card, open or as it was answered until the user leaves the news. */
export function useNewsDecision(session: number) {
	const { data } = useOpenDecision(session);
	const [answered, setAnswered] = useState<Answered | null>(null);
	const open = data && isForNews(data) ? data : null;
	const question = open ?? answered?.question;
	if (!question) return null;
	return {
		question,
		card:
			answered && question.id === answered.question.id ? (
				<Closed {...answered} />
			) : (
				<OpenDecision
					question={question}
					onAnswered={(option) => setAnswered({ question, option })}
				/>
			),
	};
}

/** It takes the focus of the button that is gone. */
function Closed({ question, option }: Answered) {
	const title = useRef<HTMLHeadingElement>(null);
	useEffect(() => title.current?.focus(), []);
	const { situation, text, about, figures, team, objective } = question;
	const year = useSeasonYear() ?? 0;
	return (
		<ClosedDecision
			ref={title}
			isOfNow
			told={{
				...{ situation, text, about, figures, team, objective, option },
				year,
				outcome: option ? "answered" : "silent",
			}}
		/>
	);
}

/** Goes back to it from the story that took its place. */
export function DecisionTile({
	question: { situation, team },
	onPick,
}: {
	question: OpenDilemma;
	onPick: () => void;
}) {
	const { t } = useTranslation();
	const { teamName } = useCast();
	return (
		<button
			type="button"
			onClick={onPick}
			className="press flex h-[72px] shrink-0 cursor-pointer items-center gap-4 bg-panel px-4 text-left hover:bg-surface"
		>
			<span aria-hidden="true">
				<TeamCrest id={team} name={teamName(team)} className="h-9 w-11" />
			</span>
			<b className="font-semibold text-[clamp(15px,1.17vw,20px)] text-warn">
				{dilemmaName(t, situation)}
			</b>
		</button>
	);
}
