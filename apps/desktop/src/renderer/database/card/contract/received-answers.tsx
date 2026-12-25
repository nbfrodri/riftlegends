import {
	type CommandOf,
	type careerCommands,
	MAX_ROUNDS,
} from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { useMoney } from "../../../money";
import { whyNotSold } from "./action-state";
import { Act, Acts, Rounds } from "./acts";
import type { TalkProps } from "./talk-props";
import { refusedText, soldText } from "./talk-text";
import { clauseOf, type Received } from "./talks";

// The three answers to an offer for a player of the user's, and the one that
// asks for more (plan 17, N2 to N4; #1620). What an answer closes or costs is
// said under its button, before it is pressed.

type Props = TalkProps<Received>;
type Given = Extract<
	CommandOf<typeof careerCommands.kinds>,
	{ kind: "market.answer" }
>["payload"];
type Reply = Given extends infer G
	? G extends unknown
		? Omit<G, "offerId">
		: never
	: never;

const useReply =
	({ talk, answer }: Props) =>
	(reply: Reply, say: Parameters<Props["answer"]>[1]) =>
		answer(
			{
				kind: "market.answer",
				payload: { offerId: talk.offer.offerId, ...reply } as Given,
			},
			say,
		);

/** Why nothing can be answered at all, if so. */
function useHalted({ talk: { offer, said }, stateWords }: Props) {
	const { t } = useTranslation();
	if (offer.kind === "buyout") return t("contract.answer.clausePaid");
	const { refusal } = said.sale;
	return refusal?.code === "wrong-action"
		? whyNotSold(refusal, stateWords)
		: undefined;
}

export function Answers(
	props: Props & {
		/** Comes back from asking for more, whose button gets the focus. */
		isBack: boolean;
		onAsk: () => void;
	},
) {
	const { t } = useTranslation();
	const { talk, file, words, stateWords, off, isBack, onAsk } = props;
	const { offer, said } = talk;
	const { refusal } = said.sale;
	const reply = useReply(props);
	const halted = useHalted(props);
	const isLast = offer.round === MAX_ROUNDS;
	return (
		<Acts>
			<Refuse {...props} halted={halted} />
			<Act
				focused={isBack}
				off={
					off || !!halted || !!refusal || isLast || offer.fee >= clauseOf(file)
				}
				note={halted ?? <Rounds now={offer.round} />}
				onClick={onAsk}
			>
				{t("contract.answer.askMore")}
			</Act>
			<Act
				main
				off={off || !!refusal}
				warn={!!refusal}
				note={
					refusal ? whyNotSold(refusal, stateWords) : <LastWord {...props} />
				}
				onClick={() =>
					reply({ answer: "sell" }, (facts) => soldText(facts, words))
				}
			>
				{t("contract.answer.sell")}
			</Act>
		</Acts>
	);
}

function Refuse(props: Props & { halted: string | undefined }) {
	const { t } = useTranslation();
	const { talk, file, words, off, halted } = props;
	const reply = useReply(props);
	const upsets = talk.said.upsets === true;
	const year = file.player.market.contract?.untilSeason;
	const costs = upsets
		? t("contract.answer.willUpset")
		: t("contract.answer.staysUntil", { year });
	return (
		<Act
			off={off || !!halted}
			warn={upsets && !halted}
			note={halted ?? costs}
			onClick={() =>
				reply({ answer: "reject" }, () => refusedText(upsets, words))
			}
		>
			{t("contract.answer.refuse")}
		</Act>
	);
}

/** Whether selling is enough: the last word is his. */
function LastWord({ talk: { said }, words: { club } }: Props) {
	const { t } = useTranslation();
	const { answer } = said.opinion;
	if (answer === "counter") return t("contract.answer.ifPaid", { club });
	return t(
		answer === "reject"
			? "contract.answer.willRefuse"
			: "contract.answer.leavesToday",
	);
}

/** What asking for more leads to, if they pay it. */
const RAISE = {
	sells: { key: "contract.answer.closes", isCost: false },
	ifPaid: { key: "contract.answer.closesIfPaid", isCost: false },
	lastRound: { key: "contract.answer.lastAsk", isCost: true },
	refuses: { key: "contract.answer.closesNot", isCost: true },
} as const;

export function Asking(
	props: Props & { /** What to ask for. */ fee: number; onBack: () => void },
) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const { talk, words, off, fee, onBack } = props;
	const reply = useReply(props);
	const raise = talk.said.raise && RAISE[talk.said.raise];
	return (
		<Acts>
			<Act onClick={onBack}>{t("contract.answer.back")}</Act>
			<Act
				main
				off={off}
				warn={raise?.isCost === true}
				note={raise && t(raise.key)}
				onClick={() =>
					reply({ answer: "negotiate", fee }, (facts) => soldText(facts, words))
				}
			>
				{t("contract.answer.ask", { amount: short(fee) })}
			</Act>
		</Acts>
	);
}
