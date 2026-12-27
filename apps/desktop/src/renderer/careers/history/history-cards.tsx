import { type ReactNode, useMemo, useState } from "react";
import { PlayerDialog } from "../../database/player-dialog";
import { StaffDialog } from "../../database/staff-dialog";
import { useSeriesOptions } from "../../draft/session";
import { CardsProvider } from "./card-link";
import { type CardPerson, useContentCards } from "./use-content-cards";

/** Opens the card of whoever `children` show; needs a series provider. */
export function HistoryCards({
	sessionId,
	children,
}: {
	sessionId: number;
	children: ReactNode;
}) {
	const [open, setOpen] = useState<{
		person: CardPerson;
		trigger: HTMLElement | null;
	}>();
	const { cards, data, players } = useContentCards(
		sessionId,
		(person, trigger) => setOpen({ person, trigger }),
	);
	const { champions } = useSeriesOptions();
	const championNames = useMemo(
		() => new Map(champions.map(({ id, name }) => [id, name])),
		[champions],
	);
	const close = () => setOpen(undefined);
	return (
		<>
			<CardsProvider cards={cards}>{children}</CardsProvider>
			{open?.person.kind === "staff" && (
				<StaffDialog {...open.person} trigger={open.trigger} onClose={close} />
			)}
			{open?.person.kind === "player" && data && (
				<PlayerDialog
					open={{ player: open.person.player, trigger: open.trigger }}
					players={players}
					averages={data.averages}
					championNames={championNames}
					stats={{ sessionId, career: true }}
					onClose={close}
				/>
			)}
		</>
	);
}
