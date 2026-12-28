import type {
	CareerFinances,
	MarketOverview,
	Role,
} from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Hourglass } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useGameDate } from "../careers/career-session";
import { Figure, type FigureDetail } from "../careers/figure";
import {
	type FinanceDetails,
	useFinanceDetails,
} from "../careers/finance-details";
import { limitParts, seasonFlow } from "../careers/finance-flow";
import { useFinances } from "../careers/finances";
import { partStyle, TONES } from "../careers/limit-bar";
import { useRoleList } from "../careers/market-stop/short-squad";
import { CoreErrorMessage } from "../core";
import { useMoney } from "../money";
import { useMarketOverview } from "./market-data";
import { windowText } from "./window-text";

// The header of the Market (plan 17, E1 and E2): whether it is open and what
// the user's club has left to sign with.

const GRID =
	"grid shrink-0 grid-cols-[auto_1fr_1fr_auto] gap-[clamp(10px,1vw,16px)]";
const BOX =
	"grid min-h-[clamp(68px,9.6vh,96px)] content-between gap-2.5 whitespace-nowrap bg-panel px-3.5 py-3 text-[15px] leading-none";
const BAR = "flex h-3.5 gap-[2px]";
const BIG =
	"font-bold font-display text-[clamp(24px,2.1vw,38px)] leading-none tracking-[-0.03em] tabular-nums";

/** Nothing for a user without a club, who can only look. */
export function MarketHeader({
	session,
	vacant,
}: {
	session: number;
	/** The positions of the user's club with nobody. */
	vacant: readonly Role[];
}) {
	const { t } = useTranslation();
	const overview = useMarketOverview();
	const finances = useFinances(session);
	const error = overview.error ?? finances.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (overview.data === undefined || finances.data === undefined)
		return (
			<div aria-hidden="true" className={GRID}>
				<div className={cn(BOX, "w-[190px]")} />
				<div className={BOX} />
				<div className={BOX} />
				<div className={cn(BOX, "w-[270px]")} />
			</div>
		);
	if (!overview.data || !finances.data) return null;
	return (
		<section aria-label={t("market.header")} className={GRID}>
			<Situation
				overview={overview.data}
				finances={finances.data}
				vacant={vacant}
			/>
		</section>
	);
}

function Situation({
	overview,
	finances,
	vacant,
}: {
	overview: MarketOverview;
	finances: CareerFinances;
	vacant: readonly Role[];
}) {
	const { t, i18n } = useTranslation();
	const date = useGameDate();
	const details = useFinanceDetails(finances, seasonFlow(finances));
	const { season } = finances;
	const { open, word, when, left } = windowText(
		overview,
		{ season, date },
		t,
		i18n.language,
	);
	return (
		<>
			<div className={cn(BOX, "min-w-[190px]")}>
				<p className="flex items-baseline gap-2">
					<b className={cn(BIG, open && "text-good")}>{word}</b>
					{left !== null && ` ${t("market.window.left", { count: left })}`}
				</p>
				{when && <span>{when}</span>}
			</div>
			{/* Outside the window that money is there, but it buys nobody. */}
			<Limit limit="transfers" usable={open} {...{ finances, details }} />
			{/* Renewing pays wages at any time. */}
			<Limit limit="wages" usable {...{ finances, details }} />
			<Squad overview={overview} vacant={vacant} />
		</>
	);
}

/** «3,39 M$ para fichar» over its bar. */
export function Limit({
	limit,
	usable,
	finances,
	details,
}: {
	limit: "transfers" | "wages";
	usable: boolean;
	finances: CareerFinances;
	details: FinanceDetails;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const left =
		limit === "wages" ? finances.wageLimit.left : finances.left.transfers;
	const over = limit === "wages" && left < 0;
	const reserved = finances.reserved[limit];
	const tone = left < 0 ? "text-bad" : usable && left > 0 && "text-good";
	return (
		<div className={BOX}>
			<p className="flex items-baseline gap-2">
				<Figure detail={details.limit(limit)} className={cn(BIG, tone)}>
					{short(Math.abs(left))}
				</Figure>{" "}
				{t(over ? "market.limit.wagesOver" : `market.limit.${limit}`)}
			</p>
			<div className="flex h-3.5 items-center gap-2.5">
				<div aria-hidden="true" className={cn(BAR, "min-w-0 flex-1")}>
					{limitParts({ finances, limit }).map((part) => (
						<span
							key={part.key}
							className={TONES[part.tone]}
							style={partStyle(part.drawn)}
						/>
					))}
				</div>
				{reserved > 0 && (
					<Reserved>
						{short(reserved)}{" "}
						<span className="sr-only">{t("market.limit.reserved")}</span>
					</Reserved>
				)}
			</div>
		</div>
	);
}

/** What the offers without an answer hold, beside the bar in its colour. */
const Reserved = ({ children }: { children: ReactNode }) => (
	<span className="flex items-baseline gap-1.5">
		<i aria-hidden="true" className={cn("size-2.5", TONES.waiting)} />
		<b className="font-semibold text-text tabular-nums">{children}</b>
	</span>
);

/** How many posts of the staff are empty, and a mark for each. */
export function Posts({
	posts: { filled, total },
}: Pick<MarketOverview, "posts">) {
	const { t } = useTranslation();
	const empty = total - filled;
	return (
		<div className={BOX}>
			<p className="flex items-baseline gap-2">
				<b className={BIG}>{empty}</b>{" "}
				{t("market.posts.empty", { count: empty })}
			</p>
			<div aria-hidden="true" className={BAR}>
				{Array.from({ length: total }, (_, post) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: a post has no other name here.
						key={post}
						className={cn("flex-1", post < filled ? TONES.spent : "bg-line")}
					/>
				))}
			</div>
		</div>
	);
}

/** Those signed, those with an offer, the ones missing and the rest. */
const placeTone = (
	place: number,
	{ roster: { players, min }, reserved }: MarketOverview["limits"],
) => {
	if (place < players) return TONES.spent;
	if (place < players + reserved.players) return TONES.waiting;
	return place < min ? TONES.over : "bg-surface";
};

/** How many players there are, of how many there can be. */
export function usePlaces({
	roster,
	reserved,
}: MarketOverview["limits"]): FigureDetail {
	const { t } = useTranslation();
	return {
		label: t("market.squad.places"),
		value: t("market.squad.range", roster),
		note: reserved.players
			? t("market.squad.reserved", { count: reserved.players })
			: undefined,
	};
}

/** The players signed, one mark per place, and the imports who start. */
function Squad({
	overview,
	vacant,
}: {
	overview: MarketOverview;
	vacant: readonly Role[];
}) {
	const { t } = useTranslation();
	const { limits } = overview;
	const { roster } = limits;
	const places = usePlaces(limits);
	const roleList = useRoleList();
	const missing = roster.min - roster.players;
	// Who, before how many.
	const lack = vacant.length
		? t("market.squad.vacant", { roles: roleList(vacant) })
		: missing > 0 && t("market.squad.missing", { count: missing });
	return (
		<div className={BOX}>
			<p className="flex items-baseline gap-2">
				<b className={cn(BIG, lack && "text-bad")}>{roster.players}</b>{" "}
				{t("market.squad.players", { count: roster.players })}
				{lack && <span className="-ms-2 text-bad">{`, ${lack}`}</span>}{" "}
				<Imports overview={overview} />
			</p>
			<Figure detail={places} className="flex h-3.5 gap-[3px]">
				{Array.from({ length: roster.max }, (_, place) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: a place has no other name.
						key={place}
						className={cn("min-w-[3px] flex-1", placeTone(place, limits))}
					/>
				))}
			</Figure>
		</div>
	);
}

/**
 * The import slots in use and, marked, whether one is about to be free: whose
 * and what each import lacks, in the tooltip (plan 52, #2047).
 */
function Imports({
	overview: { imports, importPlayers },
}: {
	overview: MarketOverview;
}) {
	const { t, i18n } = useTranslation();
	const last = importPlayers.filter(({ seasonsLeft }) => seasonsLeft === 1);
	return (
		<Figure
			detail={{
				label: t("market.squad.importsTitle"),
				value: t("market.squad.importsUsed", imports),
				lines: importPlayers.map(({ player, handle, seasonsLeft }) => ({
					key: player,
					label: handle,
					amount: t("market.squad.lacks", { count: seasonsLeft }),
				})),
				note: last.length
					? t("market.squad.frees", {
							count: last.length,
							players: new Intl.ListFormat(i18n.language).format(
								last.map(({ handle }) => handle),
							),
						})
					: undefined,
			}}
			className={cn(
				"ml-auto flex items-center gap-1.5 ps-5",
				imports.starters > imports.max && "text-bad",
			)}
		>
			{last.length > 0 && (
				<Hourglass size={14} aria-hidden="true" className="text-good" />
			)}
			{t("market.squad.imports", imports)}
		</Figure>
	);
}
