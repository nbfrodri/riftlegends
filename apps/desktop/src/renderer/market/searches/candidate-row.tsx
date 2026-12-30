import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Check, CircleHelp, X } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useGameDate } from "../../careers/career-session";
import { Level } from "../../database/staff-person";
import { TeamCrest } from "../../draft/team-crest";
import type { MarketRow } from "../../market-rows";
import { playerAge } from "../../player-age";
import { PersonCut } from "../person-cut";
import { ValueText } from "../value-text";
import { type Candidate, useSearchText } from "./search-text";

// One name of a list (plan 58, U1 and U2): why him, what he would cost and
// whether he would come. What it costs is today's, as in the rest of the
// Market.

export const CANDIDATE =
	"grid grid-cols-[minmax(150px,1fr)_minmax(170px,1.25fr)_112px_112px_minmax(120px,0.8fr)_92px] items-center gap-x-3";

const INTEREST = {
	willing: { Icon: Check, tone: "bg-good" },
	persuadable: { Icon: CircleHelp, tone: "bg-warn" },
	difficult: { Icon: X, tone: "bg-bad" },
};

function Interest({ interest }: Pick<Candidate, "interest">) {
	const { t } = useTranslation();
	const { Icon, tone } = INTEREST[interest];
	return (
		<span className="flex items-center gap-2 text-[14px] leading-tight">
			<span
				aria-hidden="true"
				className={cn(
					"grid size-5 shrink-0 place-items-center rounded-full text-on-action",
					tone,
				)}
			>
				<Icon size={13} strokeWidth={3} />
			</span>
			{t(`market.search.interest.${interest}`)}
		</span>
	);
}

/** An amount, or in words why there is none. */
const Amount = ({ children }: { children: ReactNode }) => (
	<span className="whitespace-nowrap text-right font-semibold text-[15px] tabular-nums leading-tight">
		{children}
	</span>
);

export function CandidateRow({
	candidate: { interest, reasons, salary, signed },
	player,
	mine,
	onContract,
}: {
	candidate: Candidate;
	player: MarketRow;
	mine: string;
	onContract: (trigger: HTMLElement) => void;
}) {
	const { t } = useTranslation();
	const { reason } = useSearchText();
	const age = playerAge(player.birthDate, useGameDate());
	const { team, teamName, market } = player;
	const price = market?.price;
	const [first, ...others] = reasons.map((one) => ({
		kind: one.kind,
		text: reason(one),
	}));
	return (
		<li
			className={cn(
				CANDIDATE,
				"h-[clamp(62px,10.4vh,92px)] bg-panel pe-3",
				signed && "bg-transparent outline outline-line -outline-offset-1",
			)}
		>
			<span className="flex h-full min-w-0 items-center gap-3">
				<PersonCut
					person={player}
					className={cn(
						"h-full w-[clamp(56px,5vw,84px)]",
						signed && "opacity-60 grayscale",
					)}
				/>
				<span className="grid min-w-0 gap-1.5 leading-none">
					<b className="truncate pb-0.5 font-semibold text-[17px]">
						{player.handle}{" "}
					</b>
					<span className="flex items-center gap-2.5 text-[13px] text-muted">
						<Level
							value={player.level}
							className="font-bold font-display text-[17px]"
						/>
						{age !== undefined && t("market.search.age", { age })}
						{team !== null && (
							<Tooltip content={teamName}>
								<span>
									<TeamCrest id={team} name={teamName} className="h-5 w-6" />
									<span className="sr-only">{teamName}</span>
								</span>
							</Tooltip>
						)}
					</span>
				</span>
			</span>
			{signed ? (
				<span className="col-span-5 text-[15px] text-muted">
					{team === mine
						? t("market.search.yours")
						: t("market.search.signed", { club: teamName })}
				</span>
			) : (
				<>
					<span className="grid min-w-0 gap-1 leading-tight">
						<span className="font-semibold text-[15px]">{first?.text} </span>
						{others.length > 0 && (
							<span className="text-[13px] text-muted">
								{others.map(({ kind, text }) => (
									<span key={kind} className="block truncate">
										{text}{" "}
									</span>
								))}
							</span>
						)}
					</span>
					<Amount>
						{price ? (
							<ValueText range={price} />
						) : (
							market && (
								<span className="text-good">{t("market.status.free")}</span>
							)
						)}
					</Amount>
					<Amount>{salary && <ValueText range={salary} />}</Amount>
					<Interest interest={interest} />
					<Button
						variant="secondary"
						aria-label={t("market.search.contractOf", {
							player: player.handle,
						})}
						onClick={({ currentTarget }) => onContract(currentTarget)}
						className="px-2.5 py-1.5 text-[14px]"
					>
						{t("card.contract")}
					</Button>
				</>
			)}
		</li>
	);
}
