import type { MarketSearches } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import type { DatabasePlayer } from "../../database/database-filters";
import type { Member } from "../../database/staff-table";
import { PersonCut } from "../../market/person-cut";
import { listId } from "../../market/searches/search-text";
import { Part } from "./stop-talks";

/** Who is back from a search and whom they have found (plan 58, E5). */
export function SearchBack({
	lists,
	players,
	members,
	onOpen,
}: {
	lists: MarketSearches["lists"];
	players: readonly DatabasePlayer[];
	members: readonly Member[];
	onOpen: (list: string) => void;
}) {
	const { t } = useTranslation();
	return (
		<Part title={t("career.market.searchBack")}>
			<ul className="grid gap-1.5">
				{lists.map((list) => {
					const { person, need, found } = list;
					const member = members.find(({ id }) => id === person);
					const name = member?.name ?? person;
					const ids = "candidates" in found ? found.candidates : [];
					const faces = ids.flatMap(
						({ player }) => players.find(({ id }) => id === player) ?? [],
					);
					const post = t(`market.role.${need.role}`);
					return (
						<li key={person}>
							<button
								type="button"
								onClick={() => onOpen(listId(list))}
								className="press flex h-16 w-full cursor-pointer items-center gap-3 bg-surface pe-3.5 text-left hover:bg-line"
							>
								{member && (
									<PersonCut
										person={member}
										kind="staff"
										className="h-full w-14"
									/>
								)}
								<GameRoleIcon role={need.role} size={16} />
								<span className="min-w-0 flex-1 text-[15px]">
									{faces.length
										? t("career.mail.search.found", {
												player: name,
												post,
												count: faces.length,
											})
										: t("career.mail.search.nobody", {
												player: name,
												post,
											})}{" "}
								</span>
								<span aria-hidden="true" className="flex h-full gap-[2px]">
									{faces.map((player) => (
										<PersonCut
											key={player.id}
											person={player}
											className="h-full w-12"
										/>
									))}
								</span>
								<b className="font-bold text-[15px] text-action">
									{t("career.mail.open.search")}
								</b>
							</button>
						</li>
					);
				})}
			</ul>
		</Part>
	);
}
