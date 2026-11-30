import { X } from "lucide-react";
import type { useTranslation } from "react-i18next";
import { MATCH_SPEEDS } from "../settings/match-speed";

type TFunction = ReturnType<typeof useTranslation>["t"];

/** ×1, ×4 and ×16 with the × as an icon; the name reads «×4». */
export const speedOptions = (t: TFunction) =>
	MATCH_SPEEDS.map((value) => ({
		value,
		label: (
			<>
				<span className="sr-only">
					{t("draft.match.multiplier", { value })}
				</span>
				<span aria-hidden="true" className="inline-flex items-center">
					<X size={12} />
					{value}
				</span>
			</>
		),
	}));
