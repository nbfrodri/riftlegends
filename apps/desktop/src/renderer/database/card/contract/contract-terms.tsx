import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { TeamCrest } from "../../../draft/team-crest";
import {
	AtPlace,
	ClauseLine,
	placeOn,
	Stretch,
	Usual,
	useClause,
} from "../../../market/usual-range";
import { ValueText } from "../../../market/value-text";
import type { MarketTerms } from "../../../market-rows";
import { useMoney } from "../../../money";
import type { Club, ContractFile } from "./contract-data";
import { Money } from "./factor-detail";
import { Big, Label } from "./figures";
import { MoneyAfter } from "./money-after";
import { PostLine } from "./post-lane";
import { postIn } from "./posts";
import { ResidencyLine } from "./residency-line";

// Beside the wheel with nothing lit: their contract, what they cost and what the
// user has for it (plan 17, F1; #1885).

type Contract = NonNullable<MarketTerms["contract"]>;

export function ContractTerms({ file }: { file: ContractFile }) {
	const { t } = useTranslation();
	const { person, whose, club } = file;
	const { contract, price } = person.market;
	return (
		<div className="grid gap-5">
			{whose === "free" ? <Free /> : <Signed file={file} />}
			{person.kind === "staff" && (
				<PostLine file={file} post={postIn(file, person)} />
			)}
			{club?.outlook.extended && person.kind === "player" && (
				<p className="text-[14px] leading-snug">
					{t("contract.extended", {
						role: t(`market.role.${person.role}`),
					})}
				</p>
			)}
			{whose === "free" && club && (
				<Have what="wages" amount={club.finances.wageLimit.left} usable />
			)}
			{contract && price && (
				<>
					<hr className="border-line" />
					<Cost
						contract={contract}
						price={price}
						own={whose === "own"}
						club={club}
					/>
				</>
			)}
			{person.kind === "staff" && contract?.buyout != null && (
				<>
					<hr className="border-line" />
					<Clause
						buyout={contract.buyout}
						isGuess={contract.estimated.includes("buyout")}
						payer={whose === "own" ? null : club}
					/>
				</>
			)}
			{club && person.kind === "player" && (
				<div className="grid gap-1.5">
					<ResidencyLine residency={person.market.residency} />
					<ImportSlot club={club} own={whose === "own"} />
				</div>
			)}
		</div>
	);
}

function Free() {
	const { t } = useTranslation();
	return (
		<div className="grid gap-2">
			<b className="font-display text-[22px] leading-none">
				{t("contract.free.title")}
			</b>
			<p className="text-[15px] text-muted leading-snug">
				{t("contract.free.text")}
			</p>
		</div>
	);
}

export function Signed({
	file: { person, season },
	whole = false,
}: {
	file: ContractFile;
	/** The salary with every figure, as beside an offer. */
	whole?: boolean;
}) {
	const { t } = useTranslation();
	const { short, money } = useMoney();
	const { contract } = person.market;
	if (!contract || contract.untilSeason < season)
		return <p className="text-[15px]">{t("contract.none")}</p>;
	const { salary, untilSeason, estimated } = contract;
	const ends = untilSeason === season;
	const isGuess = estimated.includes("untilSeason");
	return (
		<div className="grid gap-3">
			<div className="flex items-end justify-between gap-3">
				<span className="grid gap-1.5">
					<Label>{t("contract.salary")}</Label>
					<Big size={26}>
						<Money
							text={whole ? money(salary) : short(salary)}
							estimated={estimated.includes("salary")}
						/>
					</Big>
				</span>
				<b
					className={cn(
						"text-[15px] leading-none",
						ends ? "text-warn" : "sr-only",
					)}
				>
					{ends
						? t("contract.ends")
						: t("contract.until", { year: untilSeason })}
					{isGuess && (
						<span className="sr-only"> ({t("staff.estimatedText")})</span>
					)}
				</b>
			</div>
			<Seasons
				from={season}
				until={untilSeason}
				estimated={isGuess}
				crest={
					person.team && (
						<TeamCrest
							id={person.team}
							name={person.teamName}
							className="size-5"
						/>
					)
				}
			/>
		</div>
	);
}

/** The fewest seasons drawn, so that a short contract looks short. */
const DRAWN = 4;

/**
 * A block for each season, with his club's crest on the last one signed: that
 * one is framed on dark, because a white crest is lost on the fill (#1494).
 */
function Seasons({
	from,
	until,
	estimated,
	crest,
}: {
	from: number;
	until: number;
	estimated: boolean;
	crest: ReactNode;
}) {
	const count = Math.max(DRAWN, until - from + 1);
	const ends = until === from;
	const { t } = useTranslation();
	return (
		<span aria-hidden="true" className="flex gap-1">
			{Array.from({ length: count }, (_, index) => from + index).map((year) => (
				<span
					key={year}
					className={cn(
						"flex h-10 flex-1 items-center justify-center gap-1.5 font-bold text-[14px] tabular-nums",
						year > until && "bg-surface text-muted",
						year < until && "bg-spent text-on-action",
						year === until &&
							cn("border-2 bg-canvas", ends ? "border-warn" : "border-spent"),
					)}
				>
					{year === until && crest}
					{year === until && estimated ? (
						<Tooltip content={t("staff.estimatedWhy")}>
							<span>{year}*</span>
						</Tooltip>
					) : (
						year
					)}
				</span>
			))}
		</span>
	);
}

/** Neither closed nor stopped by a tournament, as in the header of the Market. */
const canTrade = (club: Club | null) =>
	club?.overview.window.status === "open" && club.overview.lockedBy === null;

/** All that taking someone of the staff costs, and what paying it leaves. */
export function Clause({
	buyout,
	isGuess,
	payer,
}: {
	buyout: number;
	isGuess: boolean;
	/** The user's club, if it is to pay it. */
	payer: Club | null;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const have = payer?.overview.limits.transfers;
	return (
		<div className="grid gap-3">
			<span className="flex items-end justify-between gap-3">
				<Label>{t("contract.clause")}</Label>{" "}
				<Big size={20}>
					<Money text={short(buyout)} estimated={isGuess} />
				</Big>
			</span>
			{have !== undefined &&
				(canTrade(payer) ? (
					<MoneyAfter what="transfers" now={have} then={have - buyout} />
				) : (
					<Have what="transfers" amount={have} usable={false} />
				))}
		</div>
	);
}

/** What his club asks and his clause, on a bar as long as the dearest. */
function Cost({
	contract,
	price,
	own,
	club,
}: {
	contract: Contract;
	price: NonNullable<MarketTerms["price"]>;
	own: boolean;
	club: Club | null;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const { buyout, estimated } = contract;
	const clause = useClause(contract);
	const place = placeOn(Math.max(buyout ?? 0, price.max));
	const [from, to] = [place(price.min), place(price.max)];
	const have = own ? undefined : club?.overview.limits.transfers;
	const usable = canTrade(club);
	return (
		<div className="grid gap-2.5">
			<Usual of="price" range={price} mark={clause} className="grid gap-2.5">
				<AtPlace at={(from + to) / 2}>
					<Label>{t(own ? "contract.price.own" : "contract.price.asks")}</Label>{" "}
					<Big size={20}>
						<ValueText range={price} />
					</Big>
				</AtPlace>
				<span className="relative h-4 bg-surface">
					<Stretch from={from} to={to} />
					{buyout !== null && <ClauseLine at={place(buyout)} />}
				</span>
				{buyout !== null && (
					<AtPlace at={place(buyout)}>
						<Label>{t("contract.clause")}</Label>{" "}
						<Big size={20}>
							<Money
								text={short(buyout)}
								estimated={estimated.includes("buyout")}
							/>
						</Big>
					</AtPlace>
				)}
			</Usual>
			{have !== undefined && (
				<>
					<div aria-hidden="true" className="relative h-1.5 bg-surface">
						<Stretch
							from={0}
							to={place(have)}
							className={cn("min-w-0", usable ? "bg-good" : "bg-line")}
						/>
					</div>
					<Have what="transfers" amount={have} usable={usable} />
				</>
			)}
		</div>
	);
}

/** Green is money to use, as in the header of the Market. */
function Have({
	what,
	amount,
	usable,
}: {
	what: "transfers" | "wages";
	amount: number;
	usable: boolean;
}) {
	const { short } = useMoney();
	const left = Math.max(0, amount);
	return (
		<p className="text-[14px] text-muted leading-none">
			<Trans
				i18nKey={`contract.have.${what}`}
				values={{ amount: short(left) }}
				components={{
					b: <b className={usable && left > 0 ? "text-good" : "text-text"} />,
				}}
			/>
		</p>
	);
}

function ImportSlot({ club, own }: { club: Club; own: boolean }) {
	const { t } = useTranslation();
	const { importSlot, actions } = club.outlook;
	if (!importSlot) return null;
	const isRefused = actions.offer?.refusal?.params.rule === "importSlots";
	return (
		<p className={cn("text-[14px] leading-snug", isRefused && "text-warn")}>
			{importSlot === "replaces"
				? t("contract.import.replaces")
				: t(
						own ? "contract.import.takes" : "contract.import.would",
						club.overview.imports,
					)}
		</p>
	);
}
