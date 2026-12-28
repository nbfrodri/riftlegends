import {
	MAX_CONTRACT_MONEY,
	type MarketOpening,
} from "@rift-legends/contracts";
import { Check } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../../../draft/team-crest";
import { useOpening } from "../../../market/market-data";
import { useClause } from "../../../market/usual-range";
import { useMoney } from "../../../money";
import { idOf, type Terms } from "./commands";
import type { Club, ContractFile } from "./contract-data";
import { Clause } from "./contract-terms";
import { MoneyLane } from "./money-lane";
import { PostLane } from "./post-lane";
import { clauseOf, isGuess, type OwnOffer } from "./talks";

// What an offer is made of (plan 17, O1; #1886): what goes to their club and
// what goes to them. The staff has a post instead of a fee (plan 29, #1944).

export type AskedFor = NonNullable<OwnOffer["offer"]["asks"]>;

/** Their club asks for a fee; they, for a salary. */
const askedFor = (what: "fee" | "salary", asks: AskedFor | null | undefined) =>
	asks && (asks.by === "club") === (what === "fee") ? asks.amount : null;

/** What is usual in the post offered; that of the one before while it comes. */
function useUsual(
	person: ContractFile["person"],
	{ usualSalary }: MarketOpening,
	post: Terms["post"],
) {
	const { data } = useOpening({ ...idOf(person), ...(post && { post }) });
	const last = useRef(usualSalary);
	if (data) last.current = data.usualSalary;
	return last.current;
}

/** What goes to their club, or the post offered, and what goes to them. */
export function Lanes({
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
	const { person } = file;
	const { contract, price } = person.market;
	const buyout = clauseOf(file);
	const clause = useClause(contract);
	const now = contract?.salary;
	const usualSalary = useUsual(person, opening, terms.post);
	/** Room past everything it is compared with; it does not move with it. */
	const reach = Math.round(
		1.15 * Math.max(usualSalary.max, now ?? 0, opening.terms.salary),
	);
	// Another post can lengthen the bar, never leave the figure out of it.
	const longest = useRef(reach);
	longest.current = Math.max(longest.current, reach);
	return (
		<>
			{person.kind === "staff" && file.whose !== "own" && terms.post && (
				<PostLane
					person={person}
					value={terms.post}
					disabled={disabled}
					onChange={(post) => onChange({ post })}
				/>
			)}
			{person.kind === "staff" && file.whose === "other" && (
				<Clause
					buyout={buyout}
					isGuess={isGuess(file, "buyout")}
					payer={null}
				/>
			)}
			{person.kind === "player" && file.whose === "other" && (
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
					asked={askedFor("fee", asks)}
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
				top={longest.current}
				bounds={{
					// No league says the least its staff earns.
					min: person.kind === "staff" ? 0 : club.overview.limits.minimumSalary,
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
				asked={askedFor("salary", asks)}
				limit={most?.salary ?? null}
				disabled={disabled}
				onChange={(salary) => onChange({ salary })}
			/>
		</>
	);
}

/** His club, and that it has already agreed. */
function Seller({
	file: { person, teamName },
	sells,
}: {
	file: ContractFile;
	sells: boolean;
}): ReactNode {
	const { t } = useTranslation();
	const { team } = person;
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
