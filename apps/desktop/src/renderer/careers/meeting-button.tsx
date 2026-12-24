import { Button } from "@rift-legends/ui-kit/components/button";
import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { useFinances } from "./finances";

// The way from the career's home back to the board meeting, and with it to
// «Pedir más», while the board still takes the request (plan 30, U2).

/** Opens the meeting; `null` while the career plays. */
const OpenMeetingContext = createContext<(() => void) | null>(null);
export const OpenMeetingProvider = OpenMeetingContext.Provider;

export function OpenMeetingButton({ session }: { session: number }) {
	const { t } = useTranslation();
	const open = useContext(OpenMeetingContext);
	const { data } = useFinances(session);
	if (!data || data.canAsk === null) return null;
	return (
		<Button
			variant="secondary"
			disabled={!open}
			onClick={() => open?.()}
			className="px-2.5 py-0.5 text-[13px]"
		>
			{t("career.meeting.title")}
		</Button>
	);
}
