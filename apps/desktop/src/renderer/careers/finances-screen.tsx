import type { CareerFinances, ContentDatabase } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useTranslation } from "react-i18next";
import { useActiveSeason } from "../competition/active-season";
import { useContentDatabase } from "../competition/season";
import { CoreErrorMessage } from "../core";
import { SeriesContentProvider } from "../draft/session";
import { FansView } from "../fans/fans-view";
import { ContractsStrip } from "./contracts-strip";
import { PendingMoney } from "./decision/pending-money";
import { TransferAnswer, WageAnswer } from "./finance-answers";
import { useFinanceDetails } from "./finance-details";
import { seasonFlow } from "./finance-flow";
import { useFinances } from "./finances";
import { usePromises } from "./news/promises";
import { SeasonFlow } from "./season-flow";

// Carrera > Finanzas (plan 30, U1; #1622), read only: how much can still be
// spent and paid, where the season's money goes, and who earns what until when.
// Its other view has the fans of the club (#2018).

type View = "money" | "fans";

/** What Finances opens on: the money, unless told. */
export const parseFinancesSearch = (
	search: Record<string, unknown>,
): { view?: "fans" } => (search.view === "fans" ? { view: "fans" } : {});

export function FinancesScreen({
	view,
	onView,
}: {
	view: View;
	onView: (view: View) => void;
}) {
	const { t } = useTranslation();
	const { mine, data } = useActiveSeason();
	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			<div className="flex shrink-0 items-center gap-6">
				<h1 className="font-bold font-display text-[clamp(24px,2.1vw,40px)] uppercase leading-none tracking-heading">
					{t("shell.nav.finances")}
				</h1>
				{mine && (
					<SegmentedControl
						className="text-[13px]"
						label={t("career.fans.view")}
						value={view}
						onChange={onView}
						options={[
							{ value: "money", label: t("career.fans.money") },
							{ value: "fans", label: t("career.fans.fans") },
						]}
					/>
				)}
			</div>
			{mine && data ? (
				<SeriesContentProvider sessionId={data.sessionId}>
					{view === "money" ? (
						<Finances sessionId={data.sessionId} />
					) : (
						<FansView sessionId={data.sessionId} team={mine} />
					)}
				</SeriesContentProvider>
			) : (
				<p>{t("career.squad.noTeam")}</p>
			)}
		</section>
	);
}

function Finances({ sessionId }: { sessionId: number }) {
	const { t } = useTranslation();
	const finances = useFinances(sessionId);
	const database = useContentDatabase(sessionId);
	const error = finances.error ?? database.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (!finances.data || !database.data)
		return <p role="status">{t("draft.loading")}</p>;
	return (
		<Money
			sessionId={sessionId}
			finances={finances.data}
			database={database.data}
		/>
	);
}

function Money({
	sessionId,
	finances,
	database,
}: {
	sessionId: number;
	finances: CareerFinances;
	database: ContentDatabase;
}) {
	const flow = seasonFlow(finances);
	const details = useFinanceDetails(finances, flow);
	const promises = usePromises(sessionId);
	const team = database.teams.find(({ id }) => id === finances.team);
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-[clamp(12px,2vh,26px)]">
			<div className="grid shrink-0 grid-cols-2 gap-[clamp(12px,1.4vw,24px)]">
				<TransferAnswer finances={finances} details={details} />
				<WageAnswer finances={finances} details={details} />
			</div>
			<PendingMoney finances={finances} promises={promises.data ?? []} />
			<SeasonFlow
				sessionId={sessionId}
				finances={finances}
				flow={flow}
				details={details}
				teamName={team?.name ?? finances.team}
			/>
			<ContractsStrip finances={finances} database={database} />
		</div>
	);
}
