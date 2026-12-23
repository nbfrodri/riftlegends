import type { CareerOverview } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { dayDate } from "../competition/names";

// What the user's players ask for and nobody has answered (plan 17, R1 to R4;
// #1618), next to the title of Inicio. Answering it is #1620's.

export function RequestsNotice({
	requests,
	year,
}: {
	requests: NonNullable<CareerOverview["requests"]>;
	year: number;
}) {
	const { t, i18n } = useTranslation();
	if (!requests.length) return null;
	return (
		<div
			role="status"
			className="min-w-0 max-w-[560px] overflow-hidden rounded-control border border-line bg-panel text-[14px] leading-tight"
		>
			<ul
				aria-label={t("career.requests.title")}
				className="scroll-edge max-h-[92px]"
			>
				{requests.map(({ player, handle, kind, until }) => (
					<li key={player} className="px-3 py-2">
						{t(`career.requests.${kind}`, { player: handle })}{" "}
						<span className="block text-[12px] text-muted">
							{t("career.requests.until", {
								date: dayDate(year, until, i18n.language),
							})}
						</span>
					</li>
				))}
			</ul>
		</div>
	);
}
