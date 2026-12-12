import type { Translate } from "@rift-legends/i18n";
import { X } from "lucide-react";
import { MATCH_SPEEDS } from "../settings/match-speed";

/** ×1, ×4 and ×16 with the × as an icon; the name reads «×4». */
export const speedOptions = (t: Translate) =>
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
