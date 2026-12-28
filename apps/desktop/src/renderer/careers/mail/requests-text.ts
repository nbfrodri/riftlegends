import type { MailMessage } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { isCrowd } from "./letter";

type Requests = Extract<MailMessage, { kind: "requests" }>;

/** What players ask for, in the same words in Home and in the mail (#2123). */
export function useRequestsText(nameOf: (player: string) => string) {
	const { t, i18n } = useTranslation();
	return ({ asks, players }: Requests) => {
		const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
		const names = list.format(players.map(nameOf));
		const count = players.length;
		return isCrowd(players)
			? { title: t(`career.mail.several.${asks}`, { count }), detail: names }
			: { title: t(`career.mail.requests.${asks}`, { player: names, count }) };
	};
}
