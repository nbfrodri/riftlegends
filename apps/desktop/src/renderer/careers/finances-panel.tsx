import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";
import { useMoney } from "../money";
import { useFinances, wageRoom } from "./finances";
import { Panel } from "./panel";

/** What is left of the two limits, on Inicio; a click opens Finances (U1). */
export function FinancesPanel({ session }: { session: number }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { money } = useMoney();
	const { data, error } = useFinances(session);
	if (error) return <CoreErrorMessage error={error} />;
	if (!data) return null;
	const wages = wageRoom(data).left;
	const figures = [
		{ label: t("career.finances.home.left"), amount: data.left.transfers },
		{
			label: t(
				wages < 0 ? "career.finances.home.over" : "career.finances.home.room",
			),
			amount: wages,
		},
	];
	return (
		<Panel
			title={t("shell.nav.finances")}
			className="w-[clamp(156px,12.5vw,240px)] shrink-0"
		>
			<button
				type="button"
				onClick={() => void navigate({ to: "/carrera/finanzas" })}
				className="press grid flex-1 cursor-pointer content-center gap-y-1.5 bg-panel px-[clamp(12px,1.8vh,18px)] py-[clamp(9px,1.5vh,14px)] text-left leading-tight outline-offset-2 hover:bg-surface focus-visible:outline-2 focus-visible:outline-action"
			>
				{figures.map(({ label, amount }) => (
					<span key={label} className="grid">
						<span className="text-[13px] text-muted">{label}</span>{" "}
						<b
							className={cn(
								"font-semibold text-[15px] tabular-nums",
								amount < 0 ? "text-bad" : "text-good",
							)}
						>
							{money(Math.abs(amount))}
						</b>{" "}
					</span>
				))}
			</button>
		</Panel>
	);
}
