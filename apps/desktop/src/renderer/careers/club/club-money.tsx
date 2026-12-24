import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { competitionName } from "../../competition/names";
import { EstimatedMark } from "../../estimated-mark";
import { useMoney } from "../../money";
import { Figure, type FigureDetail } from "../figure";
import { figure } from "../home/section";
import { partStyle, TONES } from "../limit-bar";
import type { Club, League } from "./club-asks";

// What a club can spend on the first day (#2007): its two limits, each drawn
// against the largest of the leagues on screen.

interface Purse {
	readonly key: "transfers" | "wages";
	readonly amount: number;
	readonly estimated: boolean;
	/** Its whole limit, of the largest one: from 0 to 1. */
	readonly share: number;
	readonly parts: readonly {
		readonly key: string;
		readonly tone: "spent" | "free";
		readonly value: number;
	}[];
	readonly detail: FigureDetail;
}

/** The two purses of any club, on the scale of `leagues`. */
export function usePurses(leagues: readonly League[]) {
	const { t, i18n } = useTranslation();
	const { money, moneyParts } = useMoney();
	const names = new Intl.ListFormat(i18n.language).format(
		leagues.map(({ id }) =>
			t("newCareer.theLeague", { league: competitionName(t, id) }),
		),
	);
	const clubs = leagues.flatMap(({ teams }) => teams);
	const most = Math.max(1, ...clubs.map((club) => club.money.transfers));
	const mostCap = Math.max(1, ...clubs.map((club) => club.money.wageLimit.cap));
	return ({ money: own }: Club): Purse[] => {
		const { players, staff } = own.wages.parts;
		const { by, cap, left } = own.wageLimit;
		// Converted together, the cap less the wages reads as what is left.
		const [capText = "", playersText = "", staffText = ""] = moneyParts(
			[
				["cap", cap],
				["players", -players],
				["staff", -staff],
			],
			"cap",
		);
		const guess = own.estimated.wages
			? t(own.estimated.cap ? "newCareer.capEstimated" : "newCareer.estimated")
			: "";
		return [
			{
				key: "transfers",
				amount: own.transfers,
				estimated: false,
				share: own.transfers / most,
				parts: [{ key: "free", tone: "free", value: own.transfers }],
				detail: {
					label: t("career.finances.home.left"),
					value: money(own.transfers),
					lines: [
						{
							key: "most",
							label: t("newCareer.richest", { leagues: names }),
							amount: money(most),
						},
					],
					note: `${t("newCareer.unspent")} ${t("newCareer.barTransfers", { leagues: names })}`,
				},
			},
			{
				key: "wages",
				amount: left,
				estimated: own.estimated.wages,
				share: cap / mostCap,
				parts: [
					{ key: "players", tone: "spent", value: players },
					{ key: "staff", tone: "spent", value: staff },
					{ key: "free", tone: "free", value: Math.max(0, left) },
				],
				detail: {
					label: t("career.finances.home.room"),
					value: money(left),
					lines: [
						{
							key: "cap",
							label: t(`career.finances.line.${by}Cap`),
							amount: capText,
						},
						{
							key: "players",
							label: t("career.finances.line.players"),
							amount: playersText,
						},
						{
							key: "staff",
							label: t("career.finances.line.staff"),
							amount: staffText,
						},
					],
					note: [t("newCareer.barWages", { leagues: names }), guess]
						.filter(Boolean)
						.join(" "),
				},
			},
		];
	};
}

const Amount = ({ purse, className }: { purse: Purse; className: string }) => {
	const { short } = useMoney();
	return (
		<b className={cn("text-good", className, figure)}>
			<span className="relative">
				{short(purse.amount)}
				{purse.estimated && <EstimatedMark />}
			</span>
		</b>
	);
};

const Bar = ({ purse, flip = false }: { purse: Purse; flip?: boolean }) => (
	<span className={cn("flex h-2.5 grow bg-canvas", flip && "flex-row-reverse")}>
		<span
			className={cn("flex gap-[2px]", flip && "flex-row-reverse")}
			style={{ width: `${purse.share * 100}%` }}
		>
			{purse.parts.map(({ key, tone, value }) => (
				<span key={key} className={TONES[tone]} style={partStyle(value)} />
			))}
		</span>
	</span>
);

/** A purse of the poster: its name and amount over its bar. */
export const PurseBlock = ({ purse }: { purse: Purse }) => (
	<Figure detail={purse.detail} className="grid gap-2">
		<span className="flex items-baseline justify-between gap-2 leading-none">
			<span className="text-[14px]">{purse.detail.label}</span>
			<Amount
				purse={purse}
				className={cn("text-[20px]", purse.estimated && "mr-2")}
			/>
		</span>
		<Bar purse={purse} />
	</Figure>
);

/** A purse of the comparison, mirrored for the club on the left. */
export const PurseRow = ({ purse, flip }: { purse: Purse; flip: boolean }) => (
	<Figure
		detail={purse.detail}
		className={cn("flex items-center gap-3", flip && "flex-row-reverse")}
	>
		<Amount
			purse={purse}
			className={cn("w-[84px] shrink-0 text-[18px]", flip && "text-right")}
		/>
		<Bar purse={purse} flip={flip} />
	</Figure>
);
