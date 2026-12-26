import { useTranslation } from "react-i18next";
import { useGameDate } from "../../../careers/career-session";
import { windowText } from "../../../market/window-text";
import { useMoney } from "../../../money";
import type { Words } from "./action-state";
import type { Club, ContractFile } from "./contract-data";

/** What an action's state is told with: the window, the money and the day. */
export function useStateWords(
	{ season, teamName }: ContractFile,
	{ overview }: Club,
): Words {
	const { t, i18n } = useTranslation();
	const { short } = useMoney();
	const date = useGameDate();
	return {
		t,
		short,
		teamName,
		lockedBy: overview.lockedBy,
		window: windowText(overview, { season, date }, t, i18n.language),
	};
}
