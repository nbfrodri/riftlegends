import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContractFile, Factor, Reason } from "./contract-data";
import { ContractWheel } from "./contract-wheel";
import { FactorDetail } from "./factor-detail";

// The two halves of the contract in a card: the wheel, and beside it what it
// is about or the detail of what the wheel lights (#1885, #1620).

export function Scene({
	file,
	reasons,
	titleId,
	hub,
	notice,
	keeps = false,
	children,
}: {
	file: ContractFile;
	reasons: readonly Reason[];
	/** Of the title, which names the whole view. */
	titleId: string;
	/** In the middle of the wheel; what they are without it. */
	hub?: ReactNode;
	notice?: ReactNode;
	/** Whether what is beside it stays under the detail: it has a state. */
	keeps?: boolean;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const [lit, setLit] = useState<Factor | null>(null);
	const { person, club } = file;
	const found = reasons.find(({ factor }) => factor === lit);
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_304px] gap-7">
			<div className="flex min-h-0 flex-col gap-2">
				<div className="flex items-center justify-between gap-4 text-[14px] leading-tight">
					<h3 id={titleId} className="font-bold text-[17px]">
						{club
							? t("contract.pair", { handle: person.handle, club: club.name })
							: person.handle}
					</h3>
					{club && <Legend />}
				</div>
				<div className="min-h-0 flex-1">
					<ContractWheel
						file={file}
						reasons={reasons}
						lit={lit}
						onLight={setLit}
					>
						{hub}
					</ContractWheel>
				</div>
				{notice}
			</div>
			<div className="flex min-h-0 flex-col justify-center">
				{found && <FactorDetail file={file} reason={found} />}
				{keeps ? <div hidden={!!found}>{children}</div> : !found && children}
			</div>
		</div>
	);
}

function Legend() {
	const { t } = useTranslation();
	return (
		<span className="flex shrink-0 gap-4 text-muted">
			<span className="inline-flex items-center gap-1.5">
				<i aria-hidden="true" className="size-3 bg-good" />
				{t("contract.for")}
			</span>
			<span className="inline-flex items-center gap-1.5">
				<i aria-hidden="true" className="size-3 bg-bad" />
				{t("contract.against")}
			</span>
		</span>
	);
}

/** In the hub: what he says, with the figure he says it for. */
export function HubSays({
	says,
	figure,
	after,
}: {
	says: string;
	figure?: string | undefined;
	after?: string;
}) {
	if (figure === undefined)
		return (
			<b className="max-w-[104px] text-center font-display text-[17px] leading-tight">
				{says}
			</b>
		);
	return (
		<span className="grid justify-items-center gap-1.5 whitespace-nowrap leading-none">
			<span className="text-[15px] text-muted">{says}</span>
			<b className="font-display text-[18px] text-warn tabular-nums tracking-[-0.03em]">
				{figure}
			</b>
			{after && <span className="text-[13px] text-muted">{after}</span>}
		</span>
	);
}
