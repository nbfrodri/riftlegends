import {
	type CareerOffers,
	type CareerOverview,
	CONTRACT_VERSION,
	type WaitingMail,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import {
	createContext,
	type RefObject,
	use,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { LeagueLogo } from "../assets/league-logo";
import { competitionName, dayDate } from "../competition/names";
import { type SeasonHandle, useTeamNames } from "../competition/season";
import { CoreErrorMessage, queryKeyOf, useCoreQuery } from "../core";
import { TeamCrest } from "../draft/team-crest";
import { useModalDialog } from "../modal-dialog";
import { ClubTrust } from "./club-trust";
import { ReputationPanel } from "./reputation-panel";
import { useSeasonCommand } from "./season-command";

// The offers of other clubs (plan 14 §6, U2): a dialog with each club, its
// league and place, its working language and the day the offer lapses.
// Accepting or turning one down first says what follows. With a club they can
// be ignored; without one, «Continuar» opens it until all are answered (W2).

type Offer = CareerOffers[number];
type Answer = "accept" | "decline";

const careerFact = (fact: CoreFact) =>
	fact.type.startsWith("career.") || fact.type === "season.created";

const offersQuery = (sessionId: number) =>
	({
		v: CONTRACT_VERSION,
		kind: "career.offers",
		sessionId,
		params: {},
	}) as const;

const waitingMailQuery = (sessionId: number) =>
	({
		v: CONTRACT_VERSION,
		kind: "career.waitingMail",
		sessionId,
		params: {},
	}) as const;

/** What waits for the user's answer; its shared rule says what changes it. */
export const useWaitingMail = (sessionId: number) =>
	useCoreQuery(waitingMailQuery(sessionId), { affectedBy: () => false });

export function useOffers(sessionId: number) {
	return useCoreQuery(offersQuery(sessionId), { affectedBy: careerFact });
}

/**
 * Takes out at once what an answer closes, before the core's new list comes:
 * the offer turned down or, with one accepted, all of them (C4).
 */
function useCloseOffers(sessionId: number) {
	const client = useQueryClient();
	return ({ offer, answer }: { offer: Offer; answer: Answer }) => {
		const isOpen = ({ offerId }: { offerId: string }) =>
			answer !== "accept" && offerId !== offer.offerId;
		client.setQueryData<CareerOffers>(
			queryKeyOf(offersQuery(sessionId)),
			(open) => open?.filter(isOpen),
		);
		client.setQueryData<WaitingMail>(
			queryKeyOf(waitingMailQuery(sessionId)),
			(mail) =>
				mail?.filter((message) => message.kind !== "bench" || isOpen(message)),
		);
	};
}

/**
 * Opens the dialog, which gives the focus to `fallback` if what opened it is
 * gone; `null` while the career plays.
 */
type OpenOffers = (fallback?: RefObject<HTMLElement | null>) => void;
const OpenOffersContext = createContext<OpenOffers | null>(null);
export const OpenOffersProvider = OpenOffersContext.Provider;
export const useOpenOffers = () => use(OpenOffersContext);

export function OpenOffersButton() {
	const { t } = useTranslation();
	const open = useOpenOffers();
	return (
		<Button disabled={!open} onClick={() => open?.()} className="px-3 py-1.5">
			{t("career.offers.open")}
		</Button>
	);
}

export function OffersDialog({
	season,
	career,
	offers,
	fallback,
	onAccepted,
	onClose,
}: {
	season: SeasonHandle;
	career: CareerOverview;
	offers: CareerOffers;
	/** Takes the focus when what opened the dialog is gone. */
	fallback: RefObject<HTMLElement | null>;
	onAccepted: () => void;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const dialog = useRef<HTMLDialogElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const title = useId();
	const { send, sending, error, clear } = useSeasonCommand(season);
	const closeOffers = useCloseOffers(season.sessionId);
	// The user's series waits: it is played before changing club (C3).
	const seriesPending = career.seriesPending === true;
	const [answering, setAnswering] = useState<{
		offer: Offer;
		answer: Answer;
	} | null>(null);

	useModalDialog(dialog, { fallback });

	// What was focused goes with each change of view: its heading is read next.
	const shown = answering ? answering.offer.offerId : offers.length;
	// biome-ignore lint/correctness/useExhaustiveDependencies: the view that is shown
	useEffect(() => {
		heading.current?.focus({ preventScroll: true });
	}, [shown]);

	async function confirm({ offer, answer }: { offer: Offer; answer: Answer }) {
		const facts = await send({
			kind: answer === "accept" ? "career.acceptOffer" : "career.declineOffer",
			payload: { offerId: offer.offerId },
		});
		if (!facts) return;
		closeOffers({ offer, answer });
		setAnswering(null);
		if (answer === "accept") onAccepted();
		else if (offers.length === 1) onClose();
	}

	/** Back to the list, without what the core said of the last answer. */
	function back() {
		clear();
		setAnswering(null);
	}

	return (
		<dialog
			ref={dialog}
			aria-labelledby={title}
			onCancel={(event) => {
				event.preventDefault();
				if (sending) return;
				if (answering) back();
				else onClose();
			}}
			className={cn(
				"m-auto max-w-none border border-line bg-panel p-0 text-text backdrop:bg-black/65",
				answering
					? "w-[min(92vw,560px)]"
					: "w-[min(94vw,1000px)] flex-col overflow-hidden open:flex",
			)}
		>
			{answering ? (
				<Confirm
					{...answering}
					career={career}
					others={offers.length - 1}
					season={season}
					heading={heading}
					title={title}
					sending={sending}
					error={
						error?.error.code === "wrong-action" ? (
							<p role="alert">{t("career.offers.seriesPending")}</p>
						) : (
							error && <CoreErrorMessage error={error} />
						)
					}
					onBack={back}
					onConfirm={() => void confirm(answering)}
				/>
			) : (
				<>
					<div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-[clamp(12px,2vh,20px)] px-[clamp(20px,2.4vw,36px)] py-[clamp(16px,2.6vh,26px)]">
						<header>
							<h2
								ref={heading}
								id={title}
								tabIndex={-1}
								className="font-bold font-display text-[clamp(20px,3.2vh,30px)] leading-tight tracking-[-0.03em] outline-none"
							>
								{t("career.offers.title")}
							</h2>
							<p className="mt-1 text-[14px] text-muted">
								{seriesPending
									? t("career.offers.seriesPending")
									: t(
											career.sacked
												? "career.offers.mustAnswer"
												: "career.offers.canIgnore",
										)}
							</p>
						</header>
						{/* Many vacancies of one day: only the list scrolls. */}
						<div className="overflow-y-auto">
							<OfferTable
								offers={offers}
								career={career}
								season={season}
								seriesPending={seriesPending}
								onAnswer={(offer, answer) => setAnswering({ offer, answer })}
							/>
						</div>
						<ReputationPanel reputation={career.reputation} />
					</div>
					<footer className="flex justify-end border-line border-t px-[clamp(20px,2.4vw,36px)] py-[clamp(12px,2vh,18px)]">
						<Button variant="secondary" onClick={onClose}>
							{t("career.offers.close")}
						</Button>
					</footer>
				</>
			)}
		</dialog>
	);
}

function OfferTable({
	offers,
	career,
	season,
	seriesPending,
	onAnswer,
}: {
	offers: CareerOffers;
	career: CareerOverview;
	season: SeasonHandle;
	seriesPending: boolean;
	onAnswer: (offer: Offer, answer: Answer) => void;
}) {
	const { t, i18n } = useTranslation();
	const teamName = useTeamNames(season.sessionId);
	return (
		<table className="w-full border-collapse text-left text-[14px]">
			<thead className="sticky top-0 z-10 bg-panel text-[12px] text-muted">
				<tr>
					<th scope="col" className="px-3 pb-1.5 font-semibold">
						{t("career.offers.club")}
					</th>
					<th scope="col" className="px-3 pb-1.5 font-semibold">
						{t("career.offers.rank")}
					</th>
					<th scope="col" className="px-3 pb-1.5 font-semibold">
						{t("career.offers.manager")}
					</th>
					<th scope="col" className="px-3 pb-1.5 font-semibold">
						{t("career.offers.language")}
					</th>
					<th scope="col" className="px-3 pb-1.5 font-semibold">
						{t("career.offers.lastDay")}
					</th>
					<th scope="col">
						<span className="sr-only">{t("career.offers.answer")}</span>
					</th>
				</tr>
			</thead>
			<tbody className="bg-surface">
				{offers.map((offer) => {
					const club = teamName(offer.team);
					const league = competitionName(t, offer.competition);
					return (
						<tr
							key={offer.offerId}
							className="border-panel border-b last:border-b-0"
						>
							<th scope="row" className="px-3 py-2 font-normal">
								<span className="flex min-w-0 items-center gap-3">
									<span aria-hidden="true" className="shrink-0">
										<TeamCrest
											id={offer.team}
											name={club}
											className="h-8 w-10 shrink-0"
										/>
									</span>
									<span className="min-w-0 leading-tight">
										<span className="block font-semibold text-[15px]">
											{club}
										</span>
										<span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
											<span aria-hidden="true">
												<LeagueLogo id={offer.competition} name={league} />
											</span>
											{league}
										</span>
									</span>
								</span>
							</th>
							<td className="px-3 py-2 tabular-nums">
								{t("career.offers.rankOf", {
									rank: offer.leagueRank,
									size: offer.leagueSize,
								})}
							</td>
							<td className="px-3 py-2">
								{offer.managerSacked
									? t("career.offers.managerSacked")
									: offer.board && (
											<ClubTrust
												board={offer.board}
												className="w-44 flex-wrap gap-y-1.5"
											/>
										)}
							</td>
							<td className="px-3 py-2">
								{offer.languagePenalty
									? t("career.offers.newLanguage", {
											region: competitionName(t, offer.region),
										})
									: t("career.offers.sameLanguage")}
							</td>
							<td className="whitespace-nowrap px-3 py-2 tabular-nums">
								{dayDate(career.year, offer.until, i18n.language)}
							</td>
							<td className="px-3 py-2">
								<span className="flex justify-end gap-2">
									<Button
										variant="secondary"
										className="px-3 py-1.5"
										aria-label={t("career.offers.declineClub", { club })}
										onClick={() => onAnswer(offer, "decline")}
									>
										{t("career.offers.decline")}
									</Button>
									<Button
										className="px-3 py-1.5"
										disabled={seriesPending}
										aria-label={t("career.offers.acceptClub", { club })}
										onClick={() => onAnswer(offer, "accept")}
									>
										{t("career.offers.accept")}
									</Button>
								</span>
							</td>
						</tr>
					);
				})}
			</tbody>
		</table>
	);
}

/** What follows an answer, in the order it matters. */
function useConsequences(
	career: CareerOverview,
	offer: Offer,
	others: number,
	teamName: (id: string) => string,
): Record<Answer, readonly string[]> {
	const { t } = useTranslation();
	const club = teamName(offer.team);
	const { sacked, team, year } = career;
	const accept = [
		...(sacked ? [] : [t("career.offers.leave", { club: teamName(team) })]),
		t("career.offers.newBoard", { club }),
		...(others ? [t("career.offers.othersLapse", { count: others })] : []),
	];
	const next = () => {
		if (!sacked) return t("career.offers.stay", { club: teamName(team) });
		if (others) return t("career.offers.left", { count: others });
		// The last offer of the preseason the wait ends with (W3).
		if (year > sacked.season) return t("career.offers.endsCareer");
		return t("career.offers.keepWaiting", { year: sacked.season + 1 });
	};
	return { accept, decline: [next()] };
}

function Confirm({
	offer,
	answer,
	career,
	others,
	season,
	heading,
	title,
	sending,
	error,
	onBack,
	onConfirm,
}: {
	offer: Offer;
	answer: Answer;
	career: CareerOverview;
	/** The offers that stay open besides this one. */
	others: number;
	season: SeasonHandle;
	heading: RefObject<HTMLHeadingElement | null>;
	title: string;
	sending: boolean;
	error: React.ReactNode;
	onBack: () => void;
	onConfirm: () => void;
}) {
	const { t } = useTranslation();
	const teamName = useTeamNames(season.sessionId);
	const consequences = useConsequences(career, offer, others, teamName);
	const club = teamName(offer.team);
	const list = useId();
	return (
		<>
			<div className="grid gap-[clamp(12px,2vh,20px)] px-[clamp(20px,2.4vw,36px)] py-[clamp(16px,2.6vh,26px)]">
				<div className="flex items-center gap-4">
					<span aria-hidden="true" className="shrink-0">
						<TeamCrest
							id={offer.team}
							name={club}
							className="h-12 w-15 shrink-0"
						/>
					</span>
					<h2
						ref={heading}
						id={title}
						tabIndex={-1}
						aria-describedby={list}
						className="font-bold font-display text-[clamp(18px,2.8vh,26px)] leading-tight tracking-[-0.03em] outline-none"
					>
						{t(`career.offers.${answer}Title`, { club })}
					</h2>
				</div>
				<ul id={list} className="grid gap-2 text-[15px] leading-snug">
					{consequences[answer].map((text) => (
						<li key={text}>{text}</li>
					))}
				</ul>
				{error}
			</div>
			<footer className="flex justify-end gap-2 border-line border-t px-[clamp(20px,2.4vw,36px)] py-[clamp(12px,2vh,18px)]">
				<Button variant="secondary" disabled={sending} onClick={onBack}>
					{t("career.offers.back")}
				</Button>
				<Button disabled={sending} onClick={onConfirm}>
					{t(`career.offers.${answer}Confirm`)}
				</Button>
			</footer>
		</>
	);
}
