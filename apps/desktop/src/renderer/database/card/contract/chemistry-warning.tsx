import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { Trans, useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../../assets/game-role-icon";
import type { ContractFile } from "./contract-data";

/** The pairs of the user's lineup that the move breaks (plan 21, Q7; #2259). */
export function ChemistryWarning({ file }: { file: ContractFile }) {
	const { t } = useTranslation();
	const change = file.club?.outlook.chemistry;
	if (!change?.lost.length) return null;
	const { incoming, lost } = change;
	const name = (player: string) =>
		file.rows.find(({ id }) => id === player)?.handle ?? player;
	return (
		<div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5">
			{lost.map(({ partner, role, series, target }) => {
				const handle = name(partner);
				const recovery =
					incoming && series
						? t("contract.chemistry.recover", {
								handle: name(incoming),
								partner: handle,
								count: series,
								target,
							})
						: t("contract.chemistry.vacant");
				const label = t("contract.chemistry.lost.label", {
					handle,
					role: t(`market.role.${role}`),
				});
				return (
					<Tooltip key={partner} focusable content={recovery}>
						<span
							role="note"
							aria-label={`${label}. ${recovery}`}
							className="inline-flex flex-wrap items-center gap-x-1.5 font-semibold text-[14px] text-warn leading-tight wrap-anywhere"
						>
							<Trans
								t={t}
								i18nKey="contract.chemistry.lost"
								values={{ handle }}
								components={{ role: <GameRoleIcon role={role} size={16} /> }}
							/>
						</span>
					</Tooltip>
				);
			})}
		</div>
	);
}
