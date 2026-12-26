import { useTranslation } from "react-i18next";
import { actionStates } from "./action-state";
import type { Club, ContractFile } from "./contract-data";
import { useStateWords } from "./state-words";

/** Where each action stands, in the place its button will have (#1886). */
export function States({ file, club }: { file: ContractFile; club: Club }) {
	const { t } = useTranslation();
	const words = useStateWords(file, club);
	return (
		<dl
			aria-label={t("contract.state.label")}
			className="grid min-h-[72px] auto-cols-[calc((100%-24px)/3)] grid-flow-col justify-end gap-3 border-line border-t pt-3.5"
		>
			{actionStates(file, club.outlook.actions, words).map(
				({ key, text, note }) => (
					<div key={key} className="grid content-start gap-1.5 leading-tight">
						<dt className="text-[13px] text-muted">
							{key === "clause"
								? t("contract.clause")
								: t(`contract.state.${key}`)}
						</dt>
						<dd className="grid gap-0.5">
							<b className="text-[15px]">{text}</b>
							{note && <span className="text-[13px] text-muted">{note}</span>}
						</dd>
					</div>
				),
			)}
		</dl>
	);
}
