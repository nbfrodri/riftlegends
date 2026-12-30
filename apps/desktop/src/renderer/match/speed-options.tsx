import type { Translate } from "@rift-legends/i18n";
import { X } from "lucide-react";
import { MATCH_SPEEDS } from "../settings/match-speed";

/** ×0.25 to ×16 with the × as an icon; the name reads «×4», or «×0,5» in Spanish. */
export const speedOptions = (t: Translate, locale: string) =>
	MATCH_SPEEDS.map((value) => {
		const shown = Number(value).toLocaleString(locale);
		return {
			value,
			label: (
				<>
					<span className="sr-only">
						{t("draft.match.multiplier", { value: shown })}
					</span>
					<span aria-hidden="true" className="inline-flex items-center">
						<X size={12} />
						{shown}
					</span>
				</>
			),
		};
	});
