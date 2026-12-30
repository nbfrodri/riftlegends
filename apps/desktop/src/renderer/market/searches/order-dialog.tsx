import type {
	CareerFinances,
	ContentDatabase,
	PlayerNeed,
	Role,
	StaffId,
} from "@rift-legends/contracts";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { Button } from "@rift-legends/ui-kit/components/button";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSeasonCommand } from "../../careers/season-command";
import type { SeasonHandle } from "../../competition/season";
import { CoreErrorMessage } from "../../core";
import type { DatabasePlayer } from "../../database/database-filters";
import type { Member } from "../../database/staff-table";
import { NeedForm } from "./need-form";
import { ScoutChoice } from "./scout-choice";
import { ANY_AGE, ANY_LEVEL, type Scout } from "./search-text";

// The order of a search (plan 58; #2118): what for, who goes and what it
// costs, all seen before it is sent.

export interface OrderProps {
	readonly season: SeasonHandle;
	readonly team: string;
	readonly database: ContentDatabase;
	readonly players: readonly DatabasePlayer[];
	readonly members: readonly Member[];
	readonly finances: CareerFinances;
	readonly scouts: readonly Scout[];
	/** What it starts with: a position, or all that was asked for before. */
	readonly first: Partial<PlayerNeed> & { readonly role: Role };
	readonly onSent: () => void;
	readonly onClose: () => void;
}

export function OrderDialog({
	season,
	team,
	database,
	players,
	members,
	finances,
	scouts,
	first,
	onSent,
	onClose,
}: OrderProps) {
	const { t } = useTranslation();
	const { send, sending, error } = useSeasonCommand(season);
	const most = {
		transfers: Math.max(0, finances.left.transfers),
		wages: Math.max(0, finances.wageLimit.left),
	};
	const [need, setNeed] = useState<PlayerNeed>({
		profile: "winNow",
		maxAge: ANY_AGE,
		minLevel: ANY_LEVEL,
		...first,
		transfers: Math.min(first.transfers ?? most.transfers, most.transfers),
		wages: Math.min(first.wages ?? most.wages, most.wages),
	});
	const inTime = scouts.filter((scout) => scout.inTime);
	const [person, setPerson] = useState<StaffId | null>(
		inTime[0]?.person ?? null,
	);
	const starterOf = (role: Role) =>
		players.find(
			(player) => player.team === team && player.role === role && !player.sub,
		);
	const order = async () => {
		if (!person || sending) return;
		if (await send({ kind: "search.start", payload: { person, need } }))
			onSent();
	};
	return (
		<AlertDialog open onOpenChange={(open) => !open && onClose()}>
			<AlertDialogContent
				title={t("market.search.title")}
				description={t("market.search.text")}
				className="w-[min(900px,calc(100vw-32px))]"
				body={
					<div className="mt-5 grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-7">
						<NeedForm
							need={need}
							most={most}
							starterOf={starterOf}
							onChange={setNeed}
						/>
						<div className="grid content-start gap-2.5">
							<ScoutChoice
								scouts={scouts}
								members={members}
								positions={database.staff?.positions[team]}
								value={person}
								onChange={setPerson}
							/>
							{!inTime.length && (
								<p className="text-[14px] text-warn leading-snug">
									{t("market.search.allLate")}
								</p>
							)}
							{error && <CoreErrorMessage error={error} />}
						</div>
					</div>
				}
			>
				<AlertDialogCancel>{t("market.search.dismiss")}</AlertDialogCancel>
				<Button disabled={!person || sending} onClick={() => void order()}>
					{t("market.search.send")}
				</Button>
			</AlertDialogContent>
		</AlertDialog>
	);
}
