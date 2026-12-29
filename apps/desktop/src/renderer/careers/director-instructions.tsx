import type { DirectorLimits } from "@rift-legends/contracts";
import {
	AlertDialogCancel,
	AlertDialogContent,
	Dialog,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { Button } from "@rift-legends/ui-kit/components/button";
import { IconButton } from "@rift-legends/ui-kit/components/icon-button";
import { SlidersHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { withdrawnText } from "../database/card/contract/director-text";
import { sameLimits, useDirector, useStaffName } from "../market/director";
import {
	DirectorBrief,
	DirectorLine,
	firstLimit,
} from "../market/director-brief";
import type { SeasonCommand } from "./season-command";

// Staff > Director deportivo (plan 30, U4; #1621): the general instructions of
// whoever has the post, for every operation without its own.

export function DirectorInstructions({
	person,
	busy,
	send,
	onSaved,
}: {
	/** Who has the post, also while they are away. */
	person: Parameters<ReturnType<typeof useStaffName>>[0];
	busy: boolean;
	send: (command: SeasonCommand) => Promise<readonly CoreFact[] | null>;
	onSaved: (told: string) => void;
}) {
	const { t } = useTranslation();
	const { view, director, most } = useDirector();
	const nameOf = useStaffName();
	const brief = useRef<HTMLDivElement>(null);
	const [draft, setDraft] = useState<DirectorLimits | null>(null);
	if (!view) return null;
	const save = async () => {
		const next = draft ?? {};
		const facts = sameLimits(view.limits, next)
			? []
			: await send({ kind: "market.instruct", payload: next });
		setDraft(null);
		if (facts) onSaved(withdrawnText(facts, t) ?? t("contract.director.saved"));
	};
	return (
		<Dialog
			open={draft !== null}
			onOpenChange={(open) => setDraft(open ? view.limits : null)}
		>
			<IconButton
				label={t("contract.director.open")}
				icon={SlidersHorizontal}
				disabled={busy}
				onClick={() => setDraft(view.limits)}
				className="shrink-0"
			/>
			<AlertDialogContent
				title={t("contract.director.title", { name: nameOf(person) })}
				description={
					<>
						{view.away && (
							<span className="mb-1 block text-warn">
								{t("contract.director.away")}
							</span>
						)}
						{t("contract.director.all")}
					</>
				}
				initialFocus={() => firstLimit(brief.current)}
				body={
					<div ref={brief} className="mt-5 grid gap-5">
						{director && <DirectorLine director={director} />}
						<DirectorBrief
							value={draft ?? view.limits}
							most={most}
							onChange={setDraft}
						/>
					</div>
				}
			>
				<AlertDialogCancel>{t("contract.director.cancel")}</AlertDialogCancel>
				<Button disabled={busy} onClick={() => void save()}>
					{t("contract.director.save")}
				</Button>
			</AlertDialogContent>
		</Dialog>
	);
}
