import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../../core";
import type { DatabasePlayer } from "../../database/database-filters";
import { useMarketRows } from "../../market/market-data";
import { Limit } from "../../market/market-header";
import { useMoney } from "../../money";
import { useFinanceDetails } from "../finance-details";
import { seasonFlow } from "../finance-flow";
import { useFinances } from "../finances";
import { Faces } from "./faces";
import { Part } from "./stop-talks";

/** As many faces as fit in one row. */
const SHOWN = 8;

interface OpeningProps {
	readonly session: number;
	/** The season in play. */
	readonly year: number;
	readonly players: readonly DatabasePlayer[];
	readonly onOpen: (player: string, trigger: HTMLElement) => void;
}

/** What there is to work with as the market opens (plan 17, P8). */
export function MarketOpening({
	session,
	year,
	players,
	onOpen,
}: OpeningProps) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const finances = useFinances(session);
	const market = useMarketRows(players);
	const error = finances.error ?? market.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (!finances.data || !market.ready)
		return <p role="status">{t("draft.loading")}</p>;
	const own = finances.data.team;
	const ending = market.rows
		.flatMap((player) => {
			const contract = player.market?.contract;
			return player.team === own && contract?.untilSeason === year
				? [{ player, salary: contract.salary }]
				: [];
		})
		.sort((a, b) => b.salary - a.salary);
	const free = market.rows
		.filter((row) => row.market?.status === "free")
		.sort((a, b) => b.level - a.level);
	return (
		<>
			<Money finances={finances.data} />
			{ending.length > 0 && (
				<Part
					title={t("career.finances.endsNow")}
					note={t("career.market.endsNote")}
				>
					<Faces
						label={t("career.finances.endsNow")}
						onOpen={onOpen}
						faces={ending.map(({ player, salary }) => ({
							player,
							figure: short(salary),
							detail: t("market.talks.yearly", { amount: money(salary) }),
						}))}
					/>
				</Part>
			)}
			{free.length > 0 && (
				<Part
					title={t("career.market.free")}
					note={t("career.market.freeNote", { count: free.length })}
				>
					<Faces
						label={t("career.market.free")}
						onOpen={onOpen}
						faces={free.slice(0, SHOWN).map((player) => ({
							player,
							figure: `${player.level}`,
							detail: t("career.market.level", { level: player.level }),
						}))}
					/>
				</Part>
			)}
		</>
	);
}

function Money({
	finances,
}: {
	finances: NonNullable<ReturnType<typeof useFinances>["data"]>;
}) {
	const details = useFinanceDetails(finances, seasonFlow(finances));
	return (
		<div className="grid grid-cols-2 gap-1.5 *:bg-surface">
			<Limit limit="transfers" usable {...{ finances, details }} />
			<Limit limit="wages" usable {...{ finances, details }} />
		</div>
	);
}
