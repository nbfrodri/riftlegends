import type { Role } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import type { SeasonOverview } from "../../competition/season";

/**
 * Why the career cannot go past the last day of the market: the positions with
 * nobody in the user's club and nobody on the way (plan 17, P9).
 */
export function useShortSquad({ stops = [] }: Partial<SeasonOverview> = {}) {
	const { t } = useTranslation();
	const roleList = useRoleList();
	for (const stop of stops)
		if (stop.kind === "lastDay" && stop.blocked && stop.missing)
			return t("career.continue.short", { roles: roleList(stop.missing) });
	return null;
}

/** «Top y Mid». */
export function useRoleList() {
	const { t, i18n } = useTranslation();
	return (roles: readonly Role[]) =>
		new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(
			roles.map((role) => t(`market.role.${role}`)),
		);
}
