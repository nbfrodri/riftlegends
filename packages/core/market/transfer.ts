import {
	MARKET_VALUE,
	type Money,
	money,
	type PlayerContract,
	type StaffContract,
} from "@rift-legends/contracts";
import { min } from "../math/int";
import { times } from "./factors";

type Contract = PlayerContract | StaffContract;

/** At signing or renewal only. The signing day's market value stays out of the contract. */
export function withSigningBuyout<T extends Contract>(
	contract: T,
	season: number,
	value: Money,
) {
	const extraYears = contract.untilSeason - season;
	if (extraYears < 0) throw new RangeError("Cannot sign an expired contract");
	const { buyoutFirstYear, buyoutPerExtraYear } = MARKET_VALUE.transfer;
	const factor = buyoutFirstYear + extraYears * buyoutPerExtraYear;
	return { ...contract, buyout: times(money.parse(value), factor) };
}

/** The last season counts. Only players have a negotiable asking price. */
export function transferTerms(
	contract: Contract | null,
	season: number,
	value: Money,
): { price: Money | null; buyout: Money | null } {
	if (!contract || contract.untilSeason < season) {
		return { price: null, buyout: null };
	}
	const buyout = contract.buyout ?? null;
	if ("staff" in contract) return { price: null, buyout };

	const { priceByYears } = MARKET_VALUE.transfer;
	const factor = priceByYears[contract.untilSeason - season] ?? priceByYears[3];
	const price = times(money.parse(value), factor);
	return { price: buyout === null ? price : min(price, buyout), buyout };
}
