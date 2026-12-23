import type { CareerFinances } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { useMoney } from "../money";
import type { FigureDetail } from "./figure";
import { type limitParts, type SeasonFlow, spentOf } from "./finance-flow";
import { wageRoom } from "./finances";
import type { MoneyLine } from "./money-lines";
import { useBudgetLines } from "./season-budget";

// What the tooltip of each figure of Finances says and a screen reader reads:
// the whole amount, what it is made of and why (plan 30, U1).

type SourceKey = SeasonFlow["sources"][number]["key"];
type PotKey = SeasonFlow["pots"][number]["key"];
type Use = SeasonFlow["uses"][number];
type LimitPart = ReturnType<typeof limitParts>[number];
type LineKey =
	"board" | "sales" | "spent" | "reserved" | "transfer" | "buyout" | "release";

/** Lines of nothing are left out. */
const counted = <Part>([, value]: readonly [Part, number]) => value !== 0;

export function useFinanceDetails(finances: CareerFinances, flow: SeasonFlow) {
	const { t } = useTranslation();
	const { money, moneyParts } = useMoney();
	const budgetLines = useBudgetLines();
	const { transferBudget, wageCap, leagueCap, wages, moved, reserved, left } =
		finances;
	const room = wageRoom(finances);

	/** Amounts that add up; `board` is also said on its own. */
	const lines = (parts: readonly (readonly [LineKey, number])[]) => {
		const shown = parts.filter(counted);
		const amounts = moneyParts(shown, "board");
		return shown.map(
			([key], i): MoneyLine => ({
				key,
				label: t(`career.finances.line.${key}`),
				amount: amounts[i] ?? "",
			}),
		);
	};
	/** What a figure of the board is made of, when it is of several parts. */
	const partsOf = (parts: Parameters<typeof budgetLines>[0]) => {
		const own = budgetLines(parts);
		return own.length > 1 ? own.map((line) => ({ ...line, part: true })) : [];
	};
	const caps = (): MoneyLine[] => [
		{
			key: "boardCap",
			label: t("career.finances.line.boardCap"),
			amount: money(wageCap.value),
		},
		...partsOf(wageCap.parts),
		...(leagueCap
			? [
					{
						key: "leagueCap",
						label: t("career.finances.line.leagueCap"),
						amount: leagueCap.estimated
							? `${money(leagueCap.value)} (${t("staff.estimatedText")})`
							: money(leagueCap.value),
					},
				]
			: []),
	];
	const lower = leagueCap ? t(`career.finances.lower.${room.by}`) : undefined;
	const spent = () =>
		lines([
			["transfer", moved.transfer],
			["buyout", moved.buyout],
			["release", moved.release],
		]);

	const sources: Record<SourceKey, () => Omit<FigureDetail, "value">> = {
		fans: () => ({ label: t("career.budget.part.fans") }),
		sponsorship: () => ({ label: t("career.budget.part.sponsorship") }),
		league: () => ({
			label: t("career.finances.league"),
			lines: budgetLines({
				distribution: finances.income.parts.distribution,
				prizes: finances.income.parts.prizes,
			}),
		}),
		extra: () => ({
			label: t("career.finances.extra"),
			// The whole budget tells a carry-over at its cap from half of it.
			lines: budgetLines(transferBudget.parts).filter(
				({ key }) => key === "carryover" || key === "granted",
			),
			note: t("career.finances.signingsOnly"),
		}),
		sales: () => ({
			label: t("career.finances.line.sales"),
			note: t("career.finances.signingsOnly"),
		}),
	};
	const pots: Record<PotKey, () => Omit<FigureDetail, "value">> = {
		transfers: () => ({
			label: t("career.finances.pot.transfers"),
			lines: lines([
				["board", transferBudget.value],
				["sales", moved.sale],
			]),
		}),
		wages: () => ({
			label: t("career.finances.wages"),
			lines: caps(),
			note: lower,
		}),
		club: () => {
			const { running, cut, forbidden } = flow.club;
			const parts = (
				[
					["running", running],
					["cut", cut],
					["forbidden", forbidden],
				] as const
			).filter(counted);
			const amounts = moneyParts(parts);
			return {
				label: t("career.finances.pot.club"),
				lines: parts.map(([key], i) => ({
					key,
					label: t(
						key === "cut"
							? "career.budget.part.objectives"
							: `career.finances.club.${key}`,
					),
					amount: amounts[i] ?? "",
				})),
			};
		},
	};
	const part = (
		limit: "transfers" | "wages",
		{ key, value }: Pick<LimitPart, "key" | "value">,
	): FigureDetail => {
		const amount = { value: money(value) };
		if (key === "waiting")
			return {
				label: t("career.finances.waiting"),
				note: t("career.finances.waitingNote"),
				...amount,
			};
		if (key === "free")
			return { label: t(`career.finances.free.${limit}`), ...amount };
		if (key === "over")
			return { label: t("career.finances.overCap"), ...amount };
		return { label: t(`career.finances.line.${key}`), ...amount };
	};

	return {
		/** What is left of a limit, or how far over it the club is, and why. */
		limit: (limit: "transfers" | "wages"): FigureDetail =>
			limit === "transfers"
				? {
						label: t("career.finances.free.transfers"),
						value: money(left.transfers),
						lines: lines([
							["board", transferBudget.value],
							["sales", moved.sale],
							["spent", -spentOf(finances)],
							["reserved", -reserved.transfers],
						]).flatMap((line) =>
							line.key === "board"
								? [line, ...partsOf(transferBudget.parts)]
								: [line],
						),
					}
				: {
						label: t(
							room.left < 0
								? "career.finances.overCap"
								: "career.finances.free.wages",
						),
						value: money(Math.abs(room.left)),
						lines: [
							...caps(),
							{
								key: "signed",
								label: t("career.finances.line.signed"),
								amount: money(wages.value),
							},
							...lines([["reserved", reserved.wages]]),
						],
						note: room.left < 0 ? t("career.finances.overNote") : lower,
					},
		/** A part of a limit's bar. */
		part,
		total: (): FigureDetail => ({
			label: t("career.finances.total"),
			value: money(flow.total),
			lines: [
				{
					key: "income",
					label: t("career.budget.income"),
					amount: money(finances.income.value),
				},
				...flow.sources
					.filter(({ key }) => key === "extra" || key === "sales")
					.map(({ key, value }) => ({
						key,
						label: sources[key]().label,
						amount: money(value),
					})),
			],
		}),
		source: ({ key, value }: SeasonFlow["sources"][number]): FigureDetail => ({
			...sources[key](),
			value: money(value),
		}),
		pot: ({ key, value }: SeasonFlow["pots"][number]): FigureDetail => ({
			...pots[key](),
			value: money(value),
		}),
		use: ({ pot, key, value }: Use): FigureDetail =>
			key === "spent"
				? {
						label: t("career.finances.line.spent"),
						value: money(value),
						lines: spent(),
					}
				: part(pot, { key, value }),
	};
}

export type FinanceDetails = ReturnType<typeof useFinanceDetails>;
