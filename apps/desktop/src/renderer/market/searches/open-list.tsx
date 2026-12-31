import type { PlayerNeed } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { CoreErrorMessage } from "../../core";
import type { DatabasePlayer } from "../../database/database-filters";
import type { Member } from "../../database/staff-table";
import { useMarketRows } from "../market-data";
import { dayText } from "../window-text";
import { CANDIDATE, CandidateRow } from "./candidate-row";
import { changed, type SearchList, useSearchText } from "./search-text";

export interface ListProps {
	readonly team: string;
	readonly players: readonly DatabasePlayer[];
	readonly members: readonly Member[];
	readonly onOrder: (need?: PlayerNeed) => void;
	/** Why nobody can go now; then there is no new order. */
	readonly blocked: string | null;
	readonly onContract: (player: DatabasePlayer, trigger: HTMLElement) => void;
}

export const nameIn = (members: readonly Member[], id: string) =>
	members.find((member) => member.id === id)?.name ?? id;

/** A list: what was asked for, who made it and its names. */
export function OpenList({
	list,
	team,
	players,
	members,
	blocked,
	onOrder,
	onContract,
}: ListProps & { list: SearchList }) {
	const { t, i18n } = useTranslation();
	const { asked, limit } = useSearchText();
	const { rows, error } = useMarketRows(players);
	const { need, person, year, until, found, confidence } = list;
	const name = nameIn(members, person);
	return (
		<section
			aria-label={t("market.search.listOf", {
				role: t(`market.role.${need.role}`),
				name,
			})}
			className="scroll-edge flex min-h-0 flex-col gap-3"
		>
			<header className="flex shrink-0 items-center justify-between gap-6">
				<div className="grid min-w-0 gap-2 leading-none">
					<h2 className="flex items-center gap-2.5 font-bold font-display text-[24px] tracking-[-0.03em]">
						<GameRoleIcon role={need.role} size={24} />
						{t(`market.role.${need.role}`)}
					</h2>
					<ul
						aria-label={t("market.search.asked.label")}
						className="flex flex-wrap gap-1.5"
					>
						{asked(need).map((text) => (
							<li
								key={text}
								className="bg-surface px-2 py-1 text-[13px] leading-none"
							>
								{text}
							</li>
						))}
					</ul>
				</div>
				<p className="grid shrink-0 justify-items-center gap-1.5 text-[14px] leading-none">
					<span>
						{t("market.search.by", {
							name,
							date: dayText(year, until, i18n.language),
						})}{" "}
					</span>
					{confidence && "candidates" in found && (
						<b className="font-semibold">
							{t(`market.search.confidence.${confidence}`)}
						</b>
					)}
				</p>
			</header>
			{error && <CoreErrorMessage error={error} />}
			{"candidates" in found ? (
				<>
					<div
						aria-hidden="true"
						className={cn(
							CANDIDATE,
							"shrink-0 pe-3 text-[13px] text-muted leading-none",
						)}
					>
						<span className="col-start-3 text-center">
							{t("market.search.head.price")}
						</span>
						<span className="text-center">
							{t("market.search.head.salary")}
						</span>
					</div>
					<ol className="flex flex-1 flex-col gap-1.5">
						{found.candidates.map((candidate) => {
							const player = rows.find(({ id }) => id === candidate.player);
							return (
								player && (
									<CandidateRow
										key={candidate.player}
										candidate={candidate}
										player={player}
										mine={team}
										onContract={(trigger) => onContract(player, trigger)}
									/>
								)
							);
						})}
					</ol>
				</>
			) : (
				<div className="grid flex-1 place-content-center justify-items-center gap-4 bg-panel p-6 text-center">
					<h3 className="font-bold font-display text-[22px] leading-tight tracking-[-0.03em]">
						{t("market.search.nobodyFits")}
					</h3>
					<p className="text-[16px] text-muted">{limit(found.limit)}</p>
					{found.limit !== "squadFull" && (
						<Button
							disabled={blocked !== null}
							onClick={() => onOrder(changed(need, found.limit))}
						>
							{t("market.search.again")}
						</Button>
					)}
				</div>
			)}
		</section>
	);
}
