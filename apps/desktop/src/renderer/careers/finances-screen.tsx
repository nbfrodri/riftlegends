import type { CareerFinances, ContentDatabase } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { useActiveSeason } from "../competition/active-season";
import { useContentDatabase } from "../competition/season";
import { CoreErrorMessage } from "../core";
import { SeriesContentProvider } from "../draft/session";
import { ContractsStrip } from "./contracts-strip";
import { TransferAnswer, WageAnswer } from "./finance-answers";
import { useFinanceDetails } from "./finance-details";
import { seasonFlow } from "./finance-flow";
import { useFinances } from "./finances";
import { SeasonFlow } from "./season-flow";

// Carrera > Finanzas (plan 30, U1; #1622), read only: how much can still be
// spent and paid, where the season's money goes, and who earns what until when.

export function FinancesScreen() {
	const { t } = useTranslation();
	const { mine, data } = useActiveSeason();
	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			<h1 className="font-bold font-display text-[clamp(24px,2.1vw,40px)] uppercase leading-none tracking-heading">
				{t("shell.nav.finances")}
			</h1>
			{mine && data ? (
				<SeriesContentProvider sessionId={data.sessionId}>
					<Finances sessionId={data.sessionId} />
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
	return <Money finances={finances.data} database={database.data} />;
}

function Money({
	finances,
	database,
}: {
	finances: CareerFinances;
	database: ContentDatabase;
}) {
	const flow = seasonFlow(finances);
	const details = useFinanceDetails(finances, flow);
	const team = database.teams.find(({ id }) => id === finances.team);
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-[clamp(12px,2vh,26px)]">
			<div className="grid shrink-0 grid-cols-2 gap-[clamp(12px,1.4vw,24px)]">
				<TransferAnswer finances={finances} details={details} />
				<WageAnswer finances={finances} details={details} />
			</div>
			<SeasonFlow
				finances={finances}
				flow={flow}
				details={details}
				teamName={team?.name ?? finances.team}
			/>
			<ContractsStrip finances={finances} database={database} />
		</div>
	);
}
