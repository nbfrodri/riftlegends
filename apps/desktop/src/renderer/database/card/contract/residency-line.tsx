import { type Residency, SEASONS_TO_RESIDE } from "@rift-legends/contracts";
import { House, IdCard, Plane } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Figure } from "../../../careers/figure";
import { EstimatedMark } from "../../../estimated-mark";

// What a player is in the league of the user's club (plan 52, part B; #2047):
// only an import takes a slot.

const ICONS = { local: House, resident: IdCard, import: Plane } as const;

/** What he is, and why; the seasons count towards a permit nobody publishes. */
function useResidency(residency: Residency) {
	const { t } = useTranslation();
	switch (residency.status) {
		case "local":
			return {
				text: t("contract.residency.local"),
				why: t("contract.residency.why.local"),
				estimated: false,
			};
		case "resident":
			return residency.since === null
				? {
						text: t("contract.residency.resident"),
						why: t("contract.residency.why.resident"),
						estimated: false,
					}
				: {
						text: t("contract.residency.since", { year: residency.since }),
						why: t("contract.residency.why.since"),
						estimated: true,
					};
		case "import":
			return {
				text: t("contract.residency.import", { count: residency.seasonsLeft }),
				why: t("contract.residency.why.import", { count: SEASONS_TO_RESIDE }),
				estimated: true,
			};
	}
}

export function ResidencyLine({ residency }: { residency: Residency }) {
	const { t } = useTranslation();
	const { text, why, estimated } = useResidency(residency);
	const Icon = ICONS[residency.status];
	return (
		<Figure
			detail={{
				label: t("contract.residency.title"),
				value: text,
				note: estimated ? `${why} ${t("contract.residency.estimated")}` : why,
			}}
			className="flex w-fit items-center gap-2 text-[14px] leading-snug"
		>
			<Icon size={16} aria-hidden="true" className="shrink-0 text-muted" />
			<span className="relative">
				{text}
				{estimated && <EstimatedMark />}
			</span>
		</Figure>
	);
}
