import {
	DECISION_FACTORS,
	PLAYER_PERSONALITIES,
} from "@rift-legends/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGameDate } from "../../../careers/career-session";
import { CoreErrorMessage } from "../../../core";
import { windowText } from "../../../market/window-text";
import { useMoney } from "../../../money";
import type { DatabasePlayer } from "../../database-filters";
import { actionStates } from "./action-state";
import {
	type Club,
	type ContractFile,
	type Factor,
	type Reason,
	useContract,
} from "./contract-data";
import { ContractTerms } from "./contract-terms";
import { ContractWheel } from "./contract-wheel";
import { FactorDetail } from "./factor-detail";

// The contract in the card of a player (plan 17, F1 to F3; #1885): on the left
// what he minds of the user's club and beside it his contract and what he
// costs, or the detail of what the wheel lights.

export function ContractView({
	player,
	players,
}: {
	player: DatabasePlayer;
	players: readonly DatabasePlayer[];
}) {
	const { file, error } = useContract(player, players);
	if (error) return <CoreErrorMessage error={error} />;
	return file ? <Contract key={player.id} file={file} /> : null;
}

/** What he minds without anybody to compare: only how much. */
const unweighed = ({ player }: ContractFile): Reason[] => {
	const { weights } = PLAYER_PERSONALITIES[player.market.personality];
	return DECISION_FACTORS.map((factor) => ({
		factor,
		weight: weights[factor],
		effect: 0,
		estimated: false,
	}));
};

function Contract({ file }: { file: ContractFile }) {
	const { t } = useTranslation();
	const id = useId();
	const [lit, setLit] = useState<Factor | null>(null);
	const { player, club } = file;
	const reasons = club?.outlook.reasons ?? unweighed(file);
	const found = reasons.find(({ factor }) => factor === lit);
	return (
		<section
			aria-labelledby={id}
			className="flex min-h-0 flex-1 flex-col gap-4"
		>
			<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_304px] gap-7">
				<div className="flex min-h-0 flex-col gap-2">
					<div className="flex items-center justify-between gap-4 text-[14px] leading-tight">
						<h3 id={id} className="font-bold text-[17px]">
							{club
								? t("contract.pair", { handle: player.handle, club: club.name })
								: player.handle}
						</h3>
						{club && <Legend />}
					</div>
					<div className="min-h-0 flex-1">
						<ContractWheel
							file={file}
							reasons={reasons}
							lit={lit}
							onLight={setLit}
						/>
					</div>
				</div>
				<div className="flex min-h-0 flex-col justify-center">
					{found ? (
						<FactorDetail file={file} reason={found} />
					) : (
						<ContractTerms file={file} />
					)}
				</div>
			</div>
			{club && <States file={file} club={club} />}
		</section>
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

/** Where each action stands, in the place its button will have (#1886). */
function States({ file, club }: { file: ContractFile; club: Club }) {
	const { t, i18n } = useTranslation();
	const { short } = useMoney();
	const date = useGameDate();
	const { overview, outlook } = club;
	const states = actionStates(file, outlook.actions, {
		t,
		short,
		lockedBy: overview.lockedBy,
		window: windowText(
			overview,
			{ season: file.season, date },
			t,
			i18n.language,
		),
	});
	return (
		<dl
			aria-label={t("contract.state.label")}
			className="grid min-h-[84px] auto-cols-[calc((100%-24px)/3)] grid-flow-col justify-end gap-3 border-line border-t pt-3.5"
		>
			{states.map(({ key, text, note }) => (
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
			))}
		</dl>
	);
}
