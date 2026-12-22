import type { CareerOverview } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { Meter } from "./meter";
import { box, Panel } from "./panel";

// The manager's reputation with what it is made of (plan 14 §6, S5 and Y4),
// which sets the level of the clubs that make offers.

type Reputation = CareerOverview["reputation"];

const PARTS = ["placements", "titles", "level"] as const;

/** «6.120 de 10.000» and its three parts, each out of its share. */
export function ReputationPanel({
	reputation,
	own = true,
}: {
	reputation: Reputation;
	/** The user's, or that of a manager of the AI (plan 52, V1). */
	own?: boolean;
}) {
	const { t, i18n } = useTranslation();
	const number = new Intl.NumberFormat(i18n.language, {
		useGrouping: true,
	});
	const outOf = (value: number, max: number) =>
		t("career.reputation.outOf", {
			value: number.format(value),
			max: number.format(max),
		});
	const label = t(
		own ? "career.reputation.title" : "career.manager.reputation",
	);
	return (
		<Panel title={label}>
			<div className={`${box} grid gap-2.5`}>
				<div className="flex items-center gap-3">
					<b className="font-display text-[clamp(18px,1.6vw,26px)] leading-none tracking-[-0.03em] tabular-nums">
						{number.format(reputation.value)}
					</b>
					<Meter
						label={label}
						value={reputation.value}
						text={outOf(reputation.value, 10_000)}
					/>
				</div>
				<dl className="grid gap-1 text-[14px]">
					{PARTS.map((part) => {
						const { points, max } = reputation.parts[part];
						return (
							<div key={part} className="flex justify-between gap-3">
								<dt>{t(`career.reputation.${part}`)}</dt>
								<dd className="shrink-0 text-muted tabular-nums">
									{outOf(points, max)}
								</dd>
							</div>
						);
					})}
				</dl>
				<p className="text-[13px] text-muted">
					{reputation.seasons
						? t(
								own
									? "career.reputation.seasons"
									: "career.manager.reputation.seasons",
								{ count: reputation.seasons },
							)
						: t(
								own
									? "career.reputation.start"
									: "career.manager.reputation.start",
							)}
				</p>
			</div>
		</Panel>
	);
}
