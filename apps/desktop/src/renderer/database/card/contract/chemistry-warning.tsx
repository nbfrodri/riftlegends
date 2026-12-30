import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import type { ContractFile } from "./contract-data";

export function ChemistryWarning({ file }: { file: ContractFile }) {
	const { t } = useTranslation();
	const change = file.club?.outlook.chemistry;
	if (!change) return null;
	const name = (player: string) =>
		file.rows.find(({ id }) => id === player)?.handle ?? player;
	return change.lost.map(({ partner, role, series, target }) => {
		if (series === 0) return null;
		const warning = t("contract.chemistry.lost", {
			handle: name(partner),
			role: t(`market.role.${role}`),
		});
		const recovery =
			change.incoming && series
				? t("contract.chemistry.recover", {
						handle: name(change.incoming),
						partner: name(partner),
						count: series,
						target,
					})
				: t("contract.chemistry.vacant");
		return (
			<Tooltip key={partner} focusable content={recovery}>
				<span
					role="note"
					aria-label={`${warning}. ${recovery}`}
					className="self-center text-center font-semibold text-[14px] text-warn leading-tight wrap-anywhere"
				>
					{warning}
				</span>
			</Tooltip>
		);
	});
}
