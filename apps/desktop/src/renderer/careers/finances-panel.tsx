import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";
import { useMoney } from "../money";
import { limitParts } from "./finance-flow";
import { useFinances, wageRoom } from "./finances";
import { partStyle, TONES } from "./limit-bar";
import { Panel } from "./panel";

/** What is left of the two limits, on Inicio; a click opens Finances (U1). */
export function FinancesPanel({ session }: { session: number }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { short } = useMoney();
	const { data, error } = useFinances(session);
	if (error) return <CoreErrorMessage error={error} />;
	if (!data) return null;
	const wages = wageRoom(data).left;
	const figures = [
		{
			limit: "transfers",
			label: t("career.finances.home.left"),
			amount: data.left.transfers,
		},
		{
			limit: "wages",
			label: t(
				wages < 0 ? "career.finances.home.over" : "career.finances.home.room",
			),
			amount: wages,
		},
	] as const;
	return (
		<Panel
			title={t("shell.nav.finances")}
			className="w-[clamp(170px,13.3vw,240px)] shrink-0"
		>
			<button
				type="button"
				onClick={() => void navigate({ to: "/carrera/finanzas" })}
				className="press grid flex-1 cursor-pointer content-center gap-y-3 bg-panel px-[clamp(12px,1.8vh,18px)] py-[clamp(9px,1.5vh,14px)] text-left leading-tight outline-offset-2 hover:bg-surface focus-visible:outline-2 focus-visible:outline-action"
			>
				{figures.map(({ limit, label, amount }) => (
					<span key={limit} className="grid gap-1.5">
						<span className="flex flex-wrap items-baseline justify-between gap-x-2">
							<span className="text-[13px] text-muted">{label}</span>{" "}
							<b
								className={cn(
									"font-semibold text-[15px] tabular-nums",
									amount < 0 ? "text-bad" : "text-good",
								)}
							>
								{short(Math.abs(amount))}
							</b>{" "}
						</span>
						<span aria-hidden="true" className="flex h-2 gap-[2px]">
							{limitParts({ finances: data, limit }).map((part) => (
								<span
									key={part.key}
									className={TONES[part.tone]}
									style={partStyle(part.drawn)}
								/>
							))}
						</span>
					</span>
				))}
			</button>
		</Panel>
	);
}
