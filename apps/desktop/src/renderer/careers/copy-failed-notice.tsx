import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCoreQuery } from "../core";
import { reasonKey } from "../core/save-failed";

// #1367, decided by the user (B4): a monthly copy that fails is told on
// Inicio with its reason in words, as «Could not save» does, until a later
// copy is made. The career keeps saving meanwhile.

/** How often the copy is asked about while it is being written. */
const WHILE_COPYING_MS = 1_000;

/** The warning of a failed monthly copy, or nothing. */
export function CopyFailedNotice({ session }: { session: number }) {
	const { t } = useTranslation();
	const status = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.copyStatus",
			sessionId: session,
			params: {},
		},
		{
			// Each command may reach a new month, whose copy starts after it.
			affectedBy: () => true,
			pollWhile: (view) => (view?.copying ? WHILE_COPYING_MS : false),
		},
	);
	const failed = status.data?.failed;
	if (!failed) return null;
	return (
		<p
			role="status"
			className="flex max-w-[min(640px,60%)] items-start gap-2.5 rounded-control border border-warn/45 bg-panel px-3 py-2 text-[14px] leading-snug"
		>
			<TriangleAlert
				aria-hidden="true"
				className="mt-0.5 size-4 shrink-0 text-warn"
			/>
			<span>
				<b className="font-semibold text-warn">{t("career.home.copyFailed")}</b>{" "}
				{t(reasonKey(failed))} {t("career.home.copyFailedNext")}
			</span>
		</p>
	);
}
