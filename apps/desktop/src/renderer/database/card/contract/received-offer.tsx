import { UserX } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { TeamCrest } from "../../../draft/team-crest";
import { useMoney } from "../../../money";
import { PersonFace } from "../person-photo";
import { Popularity } from "../popularity";
import { ChemistryWarning } from "./chemistry-warning";
import type { ContractFile } from "./contract-data";
import { AskMore, FeeLane, useAsks } from "./fee-lane";
import { Big, Label } from "./figures";
import { MoneyAfter } from "./money-after";
import { Answers, Asking } from "./received-answers";
import { HubSays, Scene } from "./scene";
import type { TalkProps } from "./talk-props";
import { clauseOf, isGuess, type Received } from "./talks";

// What another club offers for a player of the user's (plan 17, U1; #1620):
// the wheel is of that club, and beside it what it pays and what is lost.

export function ReceivedOffer(props: TalkProps<Received>) {
	const { talk, file, titleId } = props;
	const { fee } = talk.offer;
	const asks = useAsks(fee, clauseOf(file));
	const [asked, setAsked] = useState<number | null>(null);
	const [isBack, setBack] = useState(false);
	return (
		<>
			<Scene
				file={file}
				reasons={file.club?.outlook.reasons ?? []}
				titleId={titleId}
				hub={<Says talk={talk} />}
				notice={<ChemistryWarning file={props.own} />}
			>
				<Terms {...props} fee={asked === null ? fee : asks.amountOf(asked)}>
					{asked === null ? (
						<FeeLane
							fee={fee}
							price={file.person.market.price}
							clause={clauseOf(file)}
							isClauseGuess={isGuess(file, "buyout")}
						/>
					) : (
						<AskMore
							fee={fee}
							clause={clauseOf(file)}
							round={talk.offer.round + 1}
							asks={asks}
							value={asked}
							onChange={setAsked}
						/>
					)}
				</Terms>
			</Scene>
			{asked === null ? (
				<Answers
					{...props}
					isBack={isBack}
					onAsk={() => setAsked(asks.first)}
				/>
			) : (
				<Asking
					{...props}
					fee={asks.amountOf(asked)}
					onBack={() => {
						setBack(true);
						setAsked(null);
					}}
				/>
			)}
		</>
	);
}

/** Whether he would go, in the middle of the wheel. */
function Says({ talk }: { talk: Received }) {
	const { t } = useTranslation();
	const { money } = useMoney();
	const { answer, ask } = talk.said.opinion;
	if (ask !== null)
		return (
			<HubSays
				says={t("contract.answer.wouldGoFor")}
				figure={money(ask)}
				after={t("contract.answer.perYear")}
			/>
		);
	return (
		<HubSays
			says={t(
				answer === "reject"
					? "contract.answer.wantsNot"
					: "contract.answer.wouldGo",
			)}
		/>
	);
}

/** What they pay, who is left and the money after it. */
function Terms({
	talk: { offer, said },
	file,
	own,
	session,
	fee,
	children,
}: TalkProps<Received> & {
	/** What he would be sold for: theirs, or the one being asked for. */
	fee: number;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	return (
		<div className="grid gap-5">
			<div className="flex items-center gap-4">
				<TeamCrest
					id={offer.from}
					name={file.teamName(offer.from)}
					className="size-16"
				/>
				<span className="grid gap-2">
					<Label>
						{t(
							offer.kind === "buyout"
								? "contract.answer.paysClause"
								: "contract.answer.offersForHim",
						)}
					</Label>
					<Big size={34}>{short(offer.fee)}</Big>
				</span>
			</div>
			{children}
			<hr className="border-line" />
			<Loss own={own} />
			<div className="flex items-center justify-between gap-3">
				<Label>{t("player.popularity.title")}</Label>
				<Popularity sessionId={session} player={file.person.id} />
			</div>
			{own.club && (
				<MoneyAfter
					what="transfers"
					now={own.club.overview.limits.transfers}
					then={said.sale.limits.transfers + fee - offer.fee}
				/>
			)}
		</div>
	);
}

/** Who is left in his position. */
function Loss({ own: { rows, person, club } }: { own: ContractFile }) {
	const { t } = useTranslation();
	if (person.kind !== "player") return null;
	const [next] = rows
		.filter(
			({ id, team, role }) =>
				team === club?.id && role === person.role && id !== person.id,
		)
		.sort((a, b) => b.level - a.level);
	if (!next)
		return (
			<span className="flex items-center gap-3 text-warn">
				<UserX size={30} aria-hidden="true" className="shrink-0" />
				<b className="text-[16px] leading-tight">
					{t("contract.answer.without", {
						role: t(`market.role.${person.role}`),
					})}
				</b>
			</span>
		);
	return (
		<span className="flex items-center gap-3">
			<span
				aria-hidden="true"
				className="relative size-12 shrink-0 overflow-hidden bg-surface"
			>
				<PersonFace person={next} kind="player" />
			</span>
			<span className="text-[15px] leading-snug">
				<Trans
					i18nKey="contract.answer.next"
					values={{ handle: next.handle }}
					components={{ b: <b /> }}
				/>
			</span>
		</span>
	);
}
