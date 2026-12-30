import type { MatchContent, MatchEvent } from "@rift-legends/contracts";
import { idiv, max, min } from "../math/int";

// What a victim is worth under his base price (plan 38, #2186): patch 26.01's
// negative bounties (wiki «Champion gold bounties»). What he is worth over it
// is his shutdown (`spree`).

type Kill = MatchEvent["kills"][number];
type Economy = MatchContent["rules"]["economy"];

/** Gold each player's price is under his base, by player; absent at his base. */
export type Discounts = ReadonlyMap<string, number>;

/** The least a kill pays its killer. */
const LEAST_PRICE = 50;
/** Gold paid for a kill that takes one off its victim's price: 2.5, in halves. */
const PAID_PER_GOLD_X2 = 5;
/** Gold from kills and assists that gives one back, and gold farmed that does. */
const FIGHTING_PER_GOLD = 3;
const FARMING_PER_GOLD = 5;

/** `kill` with what its victim's deaths take off its gold; nothing for one on a spree. */
export function withDiscount(
	discounts: Discounts,
	kill: Kill,
	economy: Economy,
): Kill {
	if (kill.shutdown) return kill;
	const most = economy.kill + (kill.levelGold ?? 0) - LEAST_PRICE;
	const discount = min(discounts.get(kill.victim) ?? 0, most);
	return discount > 0 ? { ...kill, discount } : kill;
}

/** The discounts once each player earns `gold`, at `rate` for one back. */
function recovered(
	discounts: Discounts,
	earned: readonly (readonly [player: string, gold: number])[],
	rate: number,
): Discounts {
	if (discounts.size === 0) return discounts;
	const left = new Map(discounts);
	for (const [player, gold] of earned) {
		const discount = max(0, (left.get(player) ?? 0) - idiv(gold, rate));
		if (discount > 0) left.set(player, discount);
		else left.delete(player);
	}
	return left;
}

/** The discounts after a minute in which each player farms `farm`. */
export const afterFarm = (
	discounts: Discounts,
	farm: readonly (readonly [player: string, gold: number])[],
) => recovered(discounts, farm, FARMING_PER_GOLD);

/**
 * The discounts after `kill`: who fell is worth less by what his kill paid,
 * and who made it is worth more by what each earned. A spree that ends leaves
 * its victim at his base.
 */
export function afterKill(
	discounts: Discounts,
	kill: Kill,
	economy: Economy,
): Discounts {
	const { killer, victim, assists, levelGold = 0, discount = 0 } = kill;
	const base = economy.kill + levelGold;
	const price = base - discount;
	const bag = assists.length > 0 ? idiv(price, 2) : 0;
	const left = new Map(
		recovered(
			discounts,
			[
				[killer, price + (kill.shutdown ?? 0)],
				...assists.map((id) => [id, idiv(bag, assists.length)] as const),
			],
			FIGHTING_PER_GOLD,
		),
	);
	if (kill.shutdown) left.delete(victim);
	else {
		const taken = idiv((price + bag) * 2, PAID_PER_GOLD_X2);
		left.set(victim, min(discount + taken, base - LEAST_PRICE));
	}
	return left;
}

/**
 * What a side earns for `kills` before the price of each victim: the kill and,
 * only when someone assisted, the bag its assistants share (#2186).
 */
export const killGold = (
	kills: readonly Pick<Kill, "assists">[],
	{ kill, assist }: Economy,
) =>
	kills.reduce(
		(sum, { assists }) => sum + kill + (assists.length > 0 ? assist : 0),
		0,
	);

/**
 * What assists share of the victim's price over the usual: half of what his
 * level adds (#1301) less half of what his deaths take off (#2186).
 */
export const assistPrice = ({ assists, levelGold = 0, discount = 0 }: Kill) =>
	assists.length > 0 ? idiv(levelGold, 2) - idiv(discount, 2) : 0;

/** What the victim's price moves the gold of `kill`, its assists included. */
export const priceGold = (kill: Kill) =>
	(kill.levelGold ?? 0) - (kill.discount ?? 0) + assistPrice(kill);

/** What `kill` pays its killer over the usual: the victim's price, first blood and shutdown. */
export const killerExtra = ({
	levelGold = 0,
	discount = 0,
	firstBlood,
	shutdown = 0,
}: Kill) => levelGold - discount + (firstBlood?.killerGold ?? 0) + shutdown;
