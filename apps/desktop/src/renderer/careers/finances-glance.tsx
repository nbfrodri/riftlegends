import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";
import { useMoney } from "../money";
import { limitParts } from "./finance-flow";
import { useFinances } from "./finances";
import { big, figure, opens, small } from "./home/section";
import { partStyle, TONES } from "./limit-bar";

/** What is left of the two limits, on Inicio; a click opens Finances (U1). */
export function FinancesGlance({ session }: { session: number }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { short } = useMoney();
	const { data, error } = useFinances(session);
	if (error) return <CoreErrorMessage error={error} />;
	if (!data) return null;
	const wages = data.wageLimit.left;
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
		<section aria-label={t("shell.nav.finances")} className="grid">
			<button
				type="button"
				onClick={() => void navigate({ to: "/carrera/finanzas" })}
				className={cn(
					opens,
					"-m-1 grid cursor-pointer content-start gap-[clamp(8px,1.5vh,18px)] p-1 text-left",
				)}
			>
				{figures.map(({ limit, label, amount }) => (
					<span key={limit} className="grid gap-1.5">
						<span className="flex flex-wrap items-baseline justify-between gap-x-2 leading-none">
							<span className={small}>{label}</span>{" "}
							<b
								className={cn(
									big,
									figure,
									amount < 0 ? "text-bad" : "text-good",
								)}
							>
								{short(Math.abs(amount))}
							</b>{" "}
						</span>
						<span
							aria-hidden="true"
							className="flex h-[clamp(8px,1.3vh,14px)] gap-[2px]"
						>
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
		</section>
	);
}
