import { useTranslation } from "react-i18next";
import { useGameDate } from "../../../careers/career-session";
import { windowText } from "../../../market/window-text";
import { useMoney } from "../../../money";
import type { Words } from "./action-state";
import { wordsFor } from "./commands";
import type { Club, ContractFile } from "./contract-data";

/** What an action's state is told with: the window, the money and the day. */
export function useStateWords(
	{ season, teamName, person }: ContractFile,
	{ overview }: Club,
): Words {
	const { t, i18n } = useTranslation();
	const { short } = useMoney();
	const date = useGameDate();
	return {
		t,
		short,
		teamName,
		who: wordsFor(person),
		lockedBy: overview.lockedBy,
		isOpen: overview.window.status === "open",
		window: windowText(overview, { season, date }, t, i18n.language),
	};
}
