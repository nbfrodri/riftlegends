import type { ClubFans, Money } from "@rift-legends/contracts";
import type { SeasonFinances } from "../finance/season-finances";
import type { BoardSeason } from "./objectives";

export const movedFans = (
	_closed: BoardSeason,
	_finances: SeasonFinances,
): ReadonlyMap<string, { amount: Money; fans: ClubFans }> => new Map();
