import { MAX_ROUNDS } from "@rift-legends/contracts";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useGameDate, useSeasonYear } from "../../../careers/career-session";
import { dayDate } from "../../../competition/names";
import { TeamCrest } from "../../../draft/team-crest";
import { useStaffName } from "../../../market/director";
import { useQuote } from "../../../market/market-data";
import { isBefore } from "../../../market/window-text";
import { useMoney } from "../../../money";
import { Photo } from "../../staff-person";
import { whyNotSigned } from "./action-state";
import { Act, Acts, Rounds } from "./acts";
import { Amounts } from "./amounts";
import { offerCommand, offerOf } from "./commands";
import type { ContractFile } from "./contract-data";
import { ContractTerms } from "./contract-terms";
import { DirectorAct } from "./hand-over";
import { MoneyAfter } from "./money-after";
import { Options } from "./options";
import { PostLine } from "./post-lane";
import { HubSays, Scene } from "./scene";
import type { TalkProps } from "./talk-props";
import { offeredText } from "./talk-text";
import type { OwnOffer as Own } from "./talks";

// What came of the user's last offer for him (plan 17, U2; #1620): what he or
// his club ask for, and giving it or changing the offer (#1886).

export function OwnOffer(props: TalkProps<Own>) {
	const { talk, file, titleId } = props;
	const isMine = talk.offer.status === "your-turn";
	return (
		<>
			<Scene
				file={file}
				reasons={file.club?.outlook.reasons ?? []}
				titleId={titleId}
				hub={
					talk.opinion && <Answer offer={talk.offer} opinion={talk.opinion} />
				}
			>
				{isMine ? (
					<OnTheTable {...props} />
				) : (
					<div className="grid gap-5">
						{talk.offer.status === "waiting" && <Handled offer={talk.offer} />}
						{talk.offer.day !== null && <Waits day={talk.offer.day} />}
						<ContractTerms file={file} />
					</div>
				)}
			</Scene>
			{isMine ? <Give {...props} /> : <Waiting {...props} />}
		</>
	);
}

/** A free agent still choosing can get another offer, or none (O6). */
function Waiting(props: TalkProps<Own>) {
	const { t } = useTranslation();
	const { talk, own, off, offer, answer } = props;
	const { offerId, status } = talk.offer;
	if (status !== "waiting")
		return own.club && <Options {...props} file={own} club={own.club} />;
	return (
		<Acts>
			<Act
				off={off}
				onClick={() =>
					answer({ kind: "market.withdraw", payload: { offerId } }, () =>
						t("contract.told.withdrawn"),
					)
				}
			>
				{t("contract.act.withdraw")}
			</Act>
			<Change {...props} main off={off} offer={offer} />
		</Acts>
	);
}

/** Another round, from what was asked for. */
function Change({
	talk,
	main = false,
	off,
	offer,
}: Pick<TalkProps<Own>, "talk" | "off" | "offer"> & { main?: boolean }) {
	const { t } = useTranslation();
	const isLast = talk.offer.round === MAX_ROUNDS;
	return (
		<Act
			main={main}
			off={off || isLast}
			note={isLast ? t("contract.state.over") : undefined}
			onClick={() => offer("offer")}
		>
			{t("contract.act.change")}
		</Act>
	);
}

/** What he says, in the middle of the wheel. */
function Answer({
	offer,
	opinion,
}: {
	offer: Own["offer"];
	opinion: NonNullable<Own["opinion"]>;
}) {
	const { t } = useTranslation();
	const { money } = useMoney();
	if (opinion.ask !== null)
		return (
			<HubSays
				says={t("contract.answer.asksFor")}
				figure={money(opinion.ask)}
				after={t("contract.answer.perYear")}
			/>
		);
	if (opinion.answer !== "reject")
		return <HubSays says={t("contract.answer.thinks")} />;
	return (
		<HubSays
			says={t(
				offer.kind === "renew"
					? "contract.answer.renewsNot"
					: "contract.answer.comesNot",
			)}
		/>
	);
}

/** The director has it: why they stopped, if they did (plan 30, U4). */
function Handled({ offer: { director } }: { offer: Own["offer"] }) {
	const { t } = useTranslation();
	const nameOf = useStaffName();
	if (!director) return null;
	const { person, stopped } = director;
	const name = nameOf(person);
	return (
		<div className="flex items-center gap-2.5 bg-surface p-2 leading-tight">
			<Photo person={{ id: person, name }} size="h-10 w-8" />
			<div className="min-w-0">
				<b className="block truncate text-[15px]">
					{t("contract.director.handles", { name })}
				</b>{" "}
				{stopped && (
					<span className="block text-[13px] text-warn">
						{t(`contract.director.stopped.${stopped}`)}
					</span>
				)}
			</div>
		</div>
	);
}

function Waits({ day }: { day: number }) {
	const { t, i18n } = useTranslation();
	const today = useGameDate();
	const year = useSeasonYear() ?? 0;
	return (
		<p className="text-[15px] leading-snug">
			{isBefore(year, day, today)
				? t("contract.answer.choosesNext")
				: t("contract.answer.chooses", {
						date: dayDate(year, day, i18n.language),
					})}
		</p>
	);
}

/** The same offer with the figure asked for. */
const metOf = (file: ContractFile, { offer }: Own) => {
	const { asks } = offer;
	const amount = asks?.amount ?? 0;
	return offerOf(file, {
		...offer,
		...(asks?.by === "club" ? { fee: amount } : { salary: amount }),
	});
};

function OnTheTable({ talk, own }: TalkProps<Own>) {
	const { offer } = talk;
	const { asks, salary, fee } = offer;
	const quote = useQuote(metOf(own, talk)).data?.offer;
	const now = own.person.market.contract?.salary;
	const limits = own.club?.overview.limits;
	return (
		<div className="grid gap-5">
			<Handled offer={offer} />
			<Seller talk={talk} file={own} />
			<hr className="border-line" />
			<Amounts
				lines={[
					...(asks && asks.by !== "club"
						? [{ of: "asks" as const, dollars: asks.amount, main: true }]
						: []),
					{ of: "youOffered", dollars: salary },
					...(now === undefined ? [] : [{ of: "now" as const, dollars: now }]),
				]}
			/>
			{quote && limits && (
				<>
					<hr className="border-line" />
					{(fee > 0 || asks?.by === "club") && (
						<MoneyAfter
							what="transfers"
							now={limits.transfers}
							then={quote.limits.transfers}
						/>
					)}
					<MoneyAfter
						what="wages"
						now={limits.wageLimit.left}
						then={quote.limits.wageLimit.left}
					/>
				</>
			)}
		</div>
	);
}

/** What his club says, or until when he would sign without one to ask, and the round. */
function Seller({ talk: { offer }, file }: { talk: Own; file: ContractFile }) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const { to, kind, years, fee, asks, round } = offer;
	const isStaff = "staff" in offer;
	// Nobody has a say in a clause but them.
	if (to === null || kind === "renew" || isStaff)
		return (
			<div className="grid gap-3">
				<div className="flex items-center justify-between gap-2">
					<b className="text-[15px] leading-tight">
						{t(
							kind === "renew"
								? "contract.answer.renewal"
								: "contract.answer.signing",
							{ year: file.season + years - 1 },
						)}
					</b>
					<Rounds now={round} />
				</div>
				{isStaff && <PostLine file={file} post={offer.post} />}
			</div>
		);
	const club = file.teamName(to);
	return (
		<div className="grid gap-2.5 leading-tight">
			<div className="flex items-center gap-2.5">
				<TeamCrest id={to} name={club} className="size-9" />
				{asks?.by === "club" ? (
					<b className="min-w-0 text-[15px] text-warn">
						{t("contract.told.clubAsks", {
							club,
							amount: short(asks.amount),
						})}
					</b>
				) : (
					<b className="flex min-w-0 items-center gap-1 text-[15px] text-good">
						<Check
							size={16}
							strokeWidth={3}
							aria-hidden="true"
							className="shrink-0"
						/>
						{t("contract.answer.sells", { club })}
					</b>
				)}
			</div>
			<div className="flex items-center justify-between gap-2">
				<span className="text-[13px] text-muted tabular-nums">
					{t("contract.answer.yourFee", { amount: short(fee) })}
				</span>
				<Rounds now={round} />
			</div>
		</div>
	);
}

/** What giving it leads to. */
const MET = {
	signs: "contract.answer.signsToday",
	chooses: "contract.answer.choosesLater",
	asksHim: "contract.answer.thenHim",
} as const;

/** Gives what is asked for, if the club can. */
function Give(props: TalkProps<Own>) {
	const { talk, own, words, stateWords, off, answer } = props;
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const { asks } = talk.offer;
	const met = metOf(own, talk);
	const quote = useQuote(met).data;
	if (!asks) return null;
	const isClub = asks.by === "club";
	const refusal = quote?.refusal;
	return (
		<Acts>
			<Change {...props} />
			{talk.offer.director && (
				<DirectorAct
					file={own}
					last={talk.offer}
					off={off}
					onClick={() =>
						props.offer({
							post: "post" in talk.offer ? talk.offer.post : undefined,
						})
					}
				/>
			)}
			<Act
				main
				off={off || !quote || !!refusal}
				warn={!!refusal}
				note={
					refusal
						? whyNotSigned(refusal, stateWords)
						: talk.met && t(MET[talk.met])
				}
				onClick={() =>
					answer(offerCommand(met), (facts) => offeredText(facts, words))
				}
			>
				{isClub
					? t("contract.answer.pay", { amount: short(asks.amount) })
					: t("contract.answer.give", { amount: money(asks.amount) })}
			</Act>
		</Acts>
	);
}
