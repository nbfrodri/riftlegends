import {
	type ContentDatabase,
	type PlayerNeed,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFinances } from "../../careers/finances";
import { useOpenOffers } from "../../careers/offers";
import type { SeasonHandle } from "../../competition/season";
import type { DatabasePlayer } from "../../database/database-filters";
import type { Member } from "../../database/staff-table";
import { useSearches } from "../market-data";
import { OrderDialog } from "./order-dialog";

type First = Partial<PlayerNeed> & { readonly role: Role };

/**
 * «Encargar búsqueda» (plan 58; #2118): its button, its dialog and, when
 * nobody can go, why.
 */
export function useSearchOrder({
	session,
	season,
	team,
	content,
	players,
	members,
	vacant,
	first,
	onSent,
}: {
	session: number;
	season: SeasonHandle | null | undefined;
	/** The user's club; without one there is nobody to send. */
	team: string | undefined;
	content: ContentDatabase | undefined;
	players: readonly DatabasePlayer[];
	members: readonly Member[];
	vacant: readonly Role[];
	/** The position another screen opens it for. */
	first: Role | undefined;
	onSent: () => void;
}): {
	button: ReactNode;
	dialog: ReactNode;
	blocked: string | null;
	open: (need?: PlayerNeed) => void;
} {
	const { t } = useTranslation();
	const searches = useSearches().data;
	const finances = useFinances(session).data;
	// While the career plays, the core only takes the days it plays.
	const locked = useOpenOffers() === null;
	const [asked, setAsked] = useState<First | null>(
		first ? { role: first } : null,
	);
	const scouts = searches?.available ?? [];
	const blocked = scouts.length
		? null
		: t(
				searches?.running.length
					? "market.search.allOut"
					: "market.search.noStaff",
			);
	/** The position with nobody, or the one of the worst starter. */
	const weakest = () => {
		const levelAt = (role: Role) =>
			players.find(
				(player) => player.team === team && player.role === role && !player.sub,
			)?.level ?? 0;
		return (
			vacant[0] ??
			ROLES.reduce((worst, role) =>
				levelAt(role) < levelAt(worst) ? role : worst,
			)
		);
	};
	const open = (need?: PlayerNeed) => setAsked(need ?? { role: weakest() });
	const isReady = !!searches && !!finances && !!season && !!content;
	const button = team !== undefined && searches && (
		<Tooltip content={blocked ?? undefined}>
			<span>
				<Button
					disabled={!isReady || locked || blocked !== null}
					onClick={() => open()}
					className="px-3 py-1 text-[14px]"
				>
					{t("market.search.order")}
				</Button>
				{blocked !== null && <span className="sr-only">{blocked}</span>}
			</span>
		</Tooltip>
	);
	const dialog = asked &&
		isReady &&
		team !== undefined &&
		!locked &&
		blocked === null && (
			<OrderDialog
				season={season}
				team={team}
				database={content}
				players={players}
				members={members}
				finances={finances}
				scouts={scouts}
				first={asked}
				onSent={() => {
					setAsked(null);
					onSent();
				}}
				onClose={() => setAsked(null)}
			/>
		);
	return { button, dialog, blocked, open };
}
