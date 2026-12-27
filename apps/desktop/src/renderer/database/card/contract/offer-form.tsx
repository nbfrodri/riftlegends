import {
	MAX_CONTRACT_MONEY,
	type MarketOpening,
	type QueryParams,
} from "@rift-legends/contracts";
import { Check } from "lucide-react";
import {
	type ReactNode,
	type SubmitEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../../../core";
import { TeamCrest } from "../../../draft/team-crest";
import { useLiveQuote, useOpening } from "../../../market/market-data";
import { useClause } from "../../../market/usual-range";
import { useMoney } from "../../../money";
import { type Words, whyNotOffered } from "./action-state";
import { Act, Acts, Rounds } from "./acts";
import type { Club, ContractFile } from "./contract-data";
import { MoneyLane } from "./money-lane";
import { Room } from "./money-room";
import { HubSays, Scene } from "./scene";
import { clauseOf, isGuess, type OwnOffer } from "./talks";
import { YearBlocks } from "./year-blocks";

// The form of the user's offer for a player (plan 17, O1 to O6; #1886): the
// first one, the next round, a renewal and the clause. The wheel answers it as
// it moves, by what the user can see of him; only sending it tells the rest.

type Offered = QueryParams<"market.opening">["player"];
type Terms = Pick<MarketOpening["terms"], "fee" | "salary" | "years">;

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
	readonly onBack: () => void;
	readonly onSend: (terms: Terms) => void;
}

export function OfferForm(props: FormProps) {
	const player = props.file.player.id as Offered;
	const opening = useOpening({ player });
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
	const buyout = clauseOf(file);
	const [terms, setTerms] = useState<Terms>(() => ({
		...opening.terms,
		...(clause && { fee: buyout }),
	}));
	const player = file.player.id as Offered;
	const { answer, error } = useLiveQuote({ player, ...terms });
	const quote = answer?.quote;
	const now = club.overview.limits;
	const then = quote?.offer?.limits;
	// Each figure takes from what is left as much as it is.
	const most =
		answer && then
			? {
					fee: then.transfers + answer.terms.fee,
					salary: then.wageLimit.left + answer.terms.salary,
				}
			: null;
	return {
		terms,
		change: (next: Partial<Terms>) => {
			setTerms((last) => ({ ...last, ...next }));
			onChange();
		},
		kind: kindOf(opening, terms, buyout),
		most,
		left: {
			transfers: most ? most.fee - terms.fee : now.transfers,
			wages: most ? most.salary - terms.salary : now.wageLimit.left,
		},
		reasons: quote?.offer?.reasons ?? club.outlook.reasons,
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
			?.querySelector<HTMLInputElement>("input:not([inputmode])")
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
			<Act
				main
				off={isOff}
				warn={!!refusal}
				note={refusal ? whyNotOffered(refusal, stateWords) : t(NOTE[kind])}
			>
				{name()}
			</Act>
		</Acts>
	);
}

/** Who answers it, and when. */
const NOTE = {
	sign: "contract.answer.choosesLater",
	transfer: "contract.form.bothAnswer",
	renew: "contract.form.heAnswers",
	buyout: "contract.form.clubCannot",
} as const;

type AskedFor = NonNullable<OwnOffer["offer"]["asks"]>;

/** What the last round ended with, in the middle of the wheel. */
function Asks({ asks: { by, amount } }: { asks: AskedFor }) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	return by === "player" ? (
		<HubSays
			says={t("contract.answer.asksFor")}
			figure={money(amount)}
			after={t("contract.answer.perYear")}
		/>
	) : (
		<HubSays says={t("contract.form.clubAsks")} figure={short(amount)} />
	);
}

const askedBy = (who: AskedFor["by"], asks: AskedFor | null | undefined) =>
	asks?.by === who ? asks.amount : null;

/** What goes to his club, if he has one to pay, and what goes to him. */
function Lanes({
	file,
	club,
	opening,
	terms,
	most,
	asks,
	settles,
	disabled,
	onChange,
}: {
	file: ContractFile;
	club: Club;
	opening: MarketOpening;
	terms: Terms;
	most: { readonly fee: number; readonly salary: number } | null;
	asks: AskedFor | null | undefined;
	settles: boolean;
	disabled: boolean;
	onChange: (next: Partial<Terms>) => void;
}) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const { contract, price } = file.player.market;
	const buyout = clauseOf(file);
	const clause = useClause(contract);
	const now = contract?.salary;
	const { usualSalary } = opening;
	/** Room past everything it is compared with; it does not move with it. */
	const reach = Math.round(
		1.15 * Math.max(usualSalary.max, now ?? 0, opening.terms.salary),
	);
	return (
		<>
			{file.whose === "other" && (
				<MoneyLane
					label={t("contract.form.fee")}
					title={<Seller file={file} sells={asks?.by === "player"} />}
					value={terms.fee}
					format={short}
					step={10_000}
					top={Math.max(buyout, price?.max ?? 0, opening.terms.fee)}
					// Nothing above the clause is ever paid.
					bounds={{ min: 0, max: buyout || MAX_CONTRACT_MONEY }}
					normal={price && { ...price, of: "price" }}
					mark={clause}
					asked={askedBy("club", asks)}
					limit={most?.fee ?? null}
					settles={settles}
					disabled={disabled}
					onChange={(fee) => onChange({ fee })}
				/>
			)}
			<MoneyLane
				label={t("contract.form.salary")}
				title={t("contract.form.salary")}
				value={terms.salary}
				format={money}
				step={1_000}
				top={reach}
				bounds={{
					min: club.overview.limits.minimumSalary,
					max: MAX_CONTRACT_MONEY,
				}}
				normal={usualSalary && { ...usualSalary, of: "salary" }}
				mark={
					now === undefined
						? null
						: {
								label: t("contract.form.now"),
								dollars: now,
								isGuess: isGuess(file, "salary"),
							}
				}
				asked={askedBy("player", asks)}
				limit={most?.salary ?? null}
				disabled={disabled}
				onChange={(salary) => onChange({ salary })}
			/>
		</>
	);
}

/** His club, and that it has already agreed. */
function Seller({
	file: { player, teamName },
	sells,
}: {
	file: ContractFile;
	sells: boolean;
}): ReactNode {
	const { t } = useTranslation();
	const { team } = player;
	return (
		<>
			{team && <TeamCrest id={team} name={teamName(team)} className="size-7" />}
			{sells ? (
				<b className="flex items-center gap-1 text-good">
					<Check size={15} strokeWidth={3} aria-hidden="true" />
					{t("contract.form.sells")}
				</b>
			) : (
				t("contract.form.fee")
			)}
		</>
	);
}
