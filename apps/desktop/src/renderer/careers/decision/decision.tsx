import {
	CONTRACT_VERSION,
	type DilemmaOption,
	type KeptMessage,
	type OpenDilemma,
} from "@rift-legends/contracts";
import { dilemmaText } from "@rift-legends/i18n";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Clock } from "lucide-react";
import { type ReactNode, type Ref, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useActiveSeason } from "../../competition/active-season";
import type { SeasonHandle } from "../../competition/season";
import { CoreErrorMessage, useCoreQuery } from "../../core";
import { PersonPhoto } from "../../database/card/person-photo";
import { useUntil } from "../../market/window-text";
import { useMoney } from "../../money";
import { useSeasonYear } from "../career-session";
import { useCast } from "../news/news-data";
import { useOpenOffers } from "../offers";
import { useSeasonCommand } from "../season-command";
import { AnswerCard, GivenAnswer } from "./answer-card";
import { DecisionFront } from "./decision-front";
import { useStakes } from "./stakes";

// A decision the user is asked for (plan 55, §4; #2090): the same card where
// the board, the staff or a club write, in Correo, and where the press and the
// fans ask, in Noticias.

/** The one that waits for an answer, wherever it is answered. */
export const useOpenDecision = (session: number) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.dilemma",
			sessionId: session,
			params: {},
		},
		{ affectedBy: () => false },
	);

/** Whether it is answered in Noticias and not in Correo (plan 56). */
export const isForNews = ({ asker }: Pick<OpenDilemma, "asker">) =>
	asker === "press" || asker === "fans";

const useWhole = () => {
	const { t } = useTranslation();
	const { short } = useMoney();
	return (line: Parameters<typeof dilemmaText>[1]) =>
		dilemmaText(t, line, short);
};

/** «Playoffs»: what the board asks for today in the split it is about. */
function useAskedNow(session: number, objective: string | undefined) {
	const { t } = useTranslation();
	const { data } = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.overview",
			sessionId: session,
			params: {},
		},
		{ affectedBy: () => false },
	);
	const set = data?.objectives.find(({ id }) => id === objective);
	return set?.kind === "placement"
		? t(`career.decision.target.${set.target}`)
		: undefined;
}

/** Until when it can be answered: a day, or what happens first. */
export function useDeadline() {
	const { t } = useTranslation();
	const date = useUntil(useSeasonYear() ?? 0);
	return ({ day, until }: Pick<OpenDilemma, "day" | "until">) =>
		day === null ? t(`career.decision.until.${until}`) : date(day);
}

/** Over what the user answers: it is the manager who speaks. */
function Yours({ team }: { team: string | null }) {
	const { t } = useTranslation();
	const { teamName } = useCast();
	const yours = t("career.decision.yours");
	return (
		<p className="flex items-center gap-2.5 font-bold text-[15px] leading-none">
			<span
				aria-hidden="true"
				className="relative size-7 overflow-hidden bg-surface"
			>
				<PersonPhoto
					person={{
						...{ id: "", handle: yours, team },
						teamName: team === null ? "" : teamName(team),
					}}
					kind="staff"
					className="size-full"
				/>
			</span>
			{yours}
		</p>
	);
}

interface Asked {
	readonly question: OpenDilemma;
	/** Once the core takes the answer; `null` is «no comment». */
	readonly onAnswered: (option: DilemmaOption | null) => void;
}

/** Nothing until the career's season is there to answer to. */
export function OpenDecision(asked: Asked) {
	const { data: season } = useActiveSeason();
	return (
		season && <Question key={asked.question.id} {...asked} season={season} />
	);
}

function Question({
	question,
	onAnswered,
	season,
}: Asked & { season: SeasonHandle }) {
	const { t } = useTranslation();
	const id = useId();
	const [chosen, setChosen] = useState<string | null>(null);
	const { send, sending, error } = useSeasonCommand(season);
	// While the career plays, the core only takes the days it plays.
	const locked = useOpenOffers() === null;
	const stakesOf = useStakes();
	const target = useAskedNow(season.sessionId, question.objective);
	const { name, text, options } = useWhole()(question);
	const deadline = useDeadline()(question);
	const [person] = question.about;

	async function answer(option: DilemmaOption | null) {
		const facts = await send({
			kind: "dilemma.answer",
			payload: { id: question.id, option: option?.id ?? null },
		});
		if (facts) onAnswered(option);
	}
	const isOff = locked || sending;
	// One that goes off after it was chosen is no longer the answer (R5).
	const choice = question.options.find(
		({ id, blocked }) => id === chosen && blocked === undefined,
	);
	return (
		<DecisionFront
			{...{ name, text }}
			figures={question.figures}
			competition={question.objective?.split("/")[0]}
			team={question.team}
			about={question.about}
		>
			<div
				role="radiogroup"
				aria-label={t("career.decision.yours")}
				className="flex min-h-0 flex-1 flex-col gap-2 px-3 pt-3"
			>
				<Yours team={question.team} />
				<div className="grid min-h-0 flex-1 auto-cols-fr grid-flow-col gap-2.5">
					{question.options.map((option, at) => (
						<AnswerCard
							key={option.id}
							group={id}
							name={t("career.decision.said", {
								answer: options[at]?.label ?? option.id,
							})}
							warning={options[at]?.warning ?? null}
							stakes={stakesOf(option, {
								target,
								...(person !== undefined && { person }),
							})}
							blocked={option.blocked}
							isChosen={option.id === choice?.id}
							onChoose={() => setChosen(option.id)}
						/>
					))}
				</div>
			</div>
			{error && (
				<div className="px-3 pt-2 text-[14px] text-bad">
					<CoreErrorMessage error={error} />
				</div>
			)}
			<div className="flex shrink-0 items-center gap-3 p-3">
				<Button
					variant="secondary"
					aria-describedby={`${id}-silence`}
					disabled={isOff}
					focusableWhenDisabled={sending}
					onClick={() => void answer(null)}
				>
					{t("career.decision.silence")}
				</Button>
				<span id={`${id}-silence`} className="text-[13px] text-muted">
					{t("career.decision.silence.detail")}
				</span>
				<span className="ml-auto flex items-center gap-2 text-[14px] text-warn leading-tight">
					<Clock aria-hidden="true" className="size-[18px] shrink-0" />
					<span>{deadline}</span>
				</span>
				<Button
					disabled={isOff || !choice}
					focusableWhenDisabled={sending}
					onClick={() => choice && void answer(choice)}
					className="px-5"
				>
					{t("career.decision.answer")}
				</Button>
			</div>
		</DecisionFront>
	);
}

type Told = Pick<
	Extract<KeptMessage, { kind: "dilemma" }>,
	"situation" | "text" | "about" | "option" | "outcome"
> & {
	readonly figures?: OpenDilemma["figures"] | undefined;
	readonly team: string | null;
	readonly objective?: string | undefined;
	/** The season it was answered in. */
	readonly year: number;
};

/** What was asked and what the user chose, once it is over. */
export function ClosedDecision({
	told,
	isOfNow,
	ref,
	children,
}: {
	told: Told;
	isOfNow: boolean;
	ref: Ref<HTMLHeadingElement>;
	/** When it was. */
	children?: ReactNode;
}) {
	const { t } = useTranslation();
	const stakesOf = useStakes();
	const { option, outcome, about, figures, year, objective } = told;
	const { name, text, options } = useWhole()({
		...told,
		options: option ? [option] : [],
	});
	const [person] = about;
	const ended = {
		answered: t("career.decision.said", { answer: options[0]?.label ?? "" }),
		silent: t("career.decision.silence"),
		left: t("career.mail.ended.dilemma.left"),
		void: t("career.mail.ended.dilemma.void"),
	}[outcome];
	return (
		<DecisionFront
			{...{ name, text, figures, about, isOfNow, ref }}
			team={told.team}
			competition={objective?.split("/")[0]}
		>
			<div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
				<Yours team={told.team} />
				<GivenAnswer
					name={ended}
					stakes={
						option
							? stakesOf(option, {
									...(person !== undefined && { person }),
									closed: { year, objective },
								})
							: null
					}
				/>
				{children}
			</div>
		</DecisionFront>
	);
}
