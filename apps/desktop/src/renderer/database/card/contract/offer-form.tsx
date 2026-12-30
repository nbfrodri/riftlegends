import type { MarketOpening } from "@rift-legends/contracts";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../../../core";
import { useLiveQuote, useOpening } from "../../../market/market-data";
import { useMoney } from "../../../money";
import { type Words, whenSigned, whyNotOffered } from "./action-state";
import { Act, Acts, Rounds } from "./acts";
import { ChemistryWarning } from "./chemistry-warning";
import { idOf, offerOf, type Terms } from "./commands";
import type { Club, ContractFile } from "./contract-data";
import { DirectorAct } from "./hand-over";
import { Room } from "./money-room";
import { type AskedFor, Lanes } from "./offer-lanes";
import { HubSays, Scene } from "./scene";
import { clauseOf, type OwnOffer } from "./talks";
import { YearBlocks } from "./year-blocks";

// The form of the user's offer for a player (plan 17, O1 to O6; #1886) or for
// someone of the staff (plan 29, hiring, U3; #1944): the first one, the next
// round, a renewal and the clause. The wheel answers it as
// it moves, by what the user can see of him; only sending it tells the rest.

interface FormProps {
	readonly file: ContractFile;
	readonly club: Club;
	readonly titleId: string;
	/** The last offer for him in this window, if it goes on from one. */
	readonly last: OwnOffer | undefined;
	/** Starts from paying his clause. */
	readonly clause: boolean;
	readonly stateWords: Words;
	/** One is on its way. */
	readonly off: boolean;
	readonly onChange: () => void;
	/** To hand it over to the director, with the post chosen. */
	readonly onDelegate: (post: Terms["post"]) => void;
	readonly onBack: () => void;
	readonly onSend: (terms: Terms) => void;
}

export function OfferForm(props: FormProps) {
	const { file, last } = props;
	const { person } = file;
	// The next round goes on in the post of the last one.
	const post = person.kind === "staff" && !last ? { post: person.post } : {};
	const opening = useOpening({ ...idOf(person), ...post });
	// What it opened with: the facts of sending it bring another. One kept from
	// a form closed before is of an earlier round or day until it is asked again.
	const first = useRef<MarketOpening>(undefined);
	const isNow = !opening.isFetching && !opening.isStale;
	if (isNow) first.current ??= opening.data ?? undefined;
	if (first.current) return <Form {...props} opening={first.current} />;
	if (!isNow && !opening.error) return null;
	return <Nothing {...props} error={opening.error} />;
}

/** There is no offer to make any more: it says so and lets go back. */
function Nothing({
	titleId,
	onBack,
	error,
}: FormProps & { error: Error | null }) {
	const { t } = useTranslation();
	return (
		<>
			<div
				id={titleId}
				className="grid flex-1 place-content-center text-[17px]"
			>
				{error ? (
					<CoreErrorMessage error={error} />
				) : (
					<p role="status">{t("contract.state.notNow")}</p>
				)}
			</div>
			<Acts>
				<Act focused onClick={onBack}>
					{t("contract.answer.back")}
				</Act>
			</Acts>
		</>
	);
}

const KIND = {
	sign: "contract.form.offer",
	transfer: "contract.form.offer",
	renew: "contract.form.renew",
	buyout: "contract.form.clause",
} as const;

type Kind = keyof typeof KIND;

/** By its own figures, at once: the quote is still on its way. */
const kindOf = (
	{ kind }: MarketOpening,
	{ fee }: Terms,
	buyout: number,
): Kind =>
	kind === "sign" || kind === "renew"
		? kind
		: buyout > 0 && fee >= buyout
			? "buyout"
			: "transfer";

/** The offer as it stands, with the last thing the core said of it. */
function useDraft({ file, club, clause, opening, onChange }: OpenedProps) {
	const isStaff = file.person.kind === "staff";
	const buyout = clauseOf(file);
	const [terms, setTerms] = useState<Terms>(() => ({
		...opening.terms,
		...(clause && !isStaff && { fee: buyout }),
		...(opening.post && { post: opening.post }),
	}));
	const { answer, error } = useLiveQuote(offerOf(file, terms));
	const quote = answer?.quote;
	const now = club.overview.limits;
	const quoted = quote?.offer;
	const then = quoted?.limits;
	// Each figure takes from what is left as much as it is.
	const most =
		answer && quoted && then
			? {
					fee: then.transfers + quoted.fee,
					salary: then.wageLimit.left + answer.terms.salary,
				}
			: null;
	return {
		terms,
		change: (next: Partial<Terms>) => {
			setTerms((last) => ({ ...last, ...next }));
			onChange();
		},
		kind: isStaff ? opening.kind : kindOf(opening, terms, buyout),
		most,
		left: {
			transfers: most ? most.fee - terms.fee : now.transfers,
			wages: most ? most.salary - terms.salary : now.wageLimit.left,
		},
		reasons: quoted?.reasons ?? club.outlook.reasons,
		refusal: quote?.refusal,
		isQuoted: quote !== undefined,
		error,
	};
}

type OpenedProps = FormProps & { readonly opening: MarketOpening };

function Form(props: OpenedProps) {
	const { file, club, titleId, last, off, opening, onSend } = props;
	const { t } = useTranslation();
	const draft = useDraft(props);
	const { terms, kind, left, change } = draft;
	const figures = useRef<HTMLDivElement>(null);
	useEffect(() => {
		figures.current
			?.querySelector<HTMLElement>(
				"[role=combobox], input:not([inputmode], [aria-hidden])",
			)
			?.focus({ preventScroll: true });
	}, []);
	const isOff = off || !draft.isQuoted || !!draft.refusal;
	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		if (!isOff) onSend(terms);
	};
	const asks = last?.offer.asks;
	const { limits } = club.overview;
	return (
		<form
			// A written figure can be between two steps of its handle.
			noValidate
			onSubmit={submit}
			className="flex min-h-0 flex-1 flex-col gap-4"
		>
			<Scene
				file={{
					...file,
					matter: { kind: "offer", received: false, ...terms },
				}}
				reasons={draft.reasons}
				titleId={titleId}
				hub={asks && <Asks asks={asks} />}
				notice={kind !== "renew" && <ChemistryWarning file={file} />}
				keeps
			>
				<div ref={figures} className="grid gap-[18px]">
					<div className="flex items-center justify-between gap-2">
						<b className="text-[17px] leading-tight">{t(KIND[kind])}</b>
						<Rounds now={opening.round} />
					</div>
					<Lanes
						file={file}
						club={club}
						opening={opening}
						terms={terms}
						most={draft.most}
						asks={asks}
						settles={kind === "buyout"}
						disabled={off}
						onChange={change}
					/>
					<YearBlocks
						from={file.season}
						least={opening.minYears}
						value={terms.years}
						disabled={off}
						onChange={(years) => change({ years })}
					/>
					<hr className="border-line" />
					<div className="grid grid-cols-2 gap-4">
						<Room
							name={t("contract.form.transfers")}
							now={limits.transfers}
							then={left.transfers}
						/>
						<Room
							name={t("contract.form.wages")}
							now={limits.wageLimit.left}
							then={left.wages}
						/>
					</div>
				</div>
			</Scene>
			{draft.error && <CoreErrorMessage error={draft.error} />}
			<Buttons {...props} {...draft} isOff={isOff} />
		</form>
	);
}

function Buttons({
	file,
	last,
	clause,
	onDelegate,
	opening: { round },
	terms,
	kind,
	refusal,
	stateWords,
	off,
	isOff,
	onBack,
}: OpenedProps & ReturnType<typeof useDraft> & { isOff: boolean }) {
	const { t } = useTranslation();
	const { money } = useMoney();
	const name = () => {
		if (kind === "renew")
			return t("contract.form.renewFor", { amount: money(terms.salary) });
		if (kind === "buyout") return t("contract.act.clause");
		return t(round > 1 ? "contract.form.again" : "contract.act.sign");
	};
	return (
		<Acts>
			<Act off={off} onClick={onBack}>
				{t("contract.answer.back")}
			</Act>
			{!clause && (
				<DirectorAct
					file={file}
					last={last?.offer}
					off={off}
					onClick={() => onDelegate(terms.post)}
				/>
			)}
			<Act
				main
				off={isOff}
				warn={!!refusal}
				note={
					refusal
						? whyNotOffered(refusal, stateWords)
						: kind === "sign"
							? whenSigned(stateWords)
							: t(NOTE[kind])
				}
			>
				{name()}
			</Act>
		</Acts>
	);
}

/** Who answers it, and when. */
const NOTE = {
	transfer: "contract.form.bothAnswer",
	renew: "contract.form.heAnswers",
	buyout: "contract.form.clubCannot",
} as const;

/** What the last round ended with, in the middle of the wheel. */
function Asks({ asks: { by, amount } }: { asks: AskedFor }) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	return by === "club" ? (
		<HubSays says={t("contract.form.clubAsks")} figure={short(amount)} />
	) : (
		<HubSays
			says={t("contract.answer.asksFor")}
			figure={money(amount)}
			after={t("contract.answer.perYear")}
		/>
	);
}
