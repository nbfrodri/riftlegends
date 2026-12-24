import type { CareerFinances } from "@rift-legends/contracts";

// The figures of Finances as amounts, without texts (plan 30, U1): the money
// of the season from where it comes to what it is for, and the bars of the two
// limits. What is left always comes from the core.

/** Lines, bands and segments of nothing are left out. */
const counted = ({ value }: { readonly value: number }) => value > 0;

/** What signings have already cost. */
export const spentOf = ({ moved }: Pick<CareerFinances, "moved">) =>
	moved.transfer + moved.buyout + moved.release;

export function seasonFlow(finances: CareerFinances) {
	const {
		income,
		transferBudget,
		wageCap,
		wages,
		moved,
		reserved,
		left,
		wageLimit,
	} = finances;
	const { granted, carryover, objectives } = transferBudget.parts;
	const { fans, sponsorship, distribution, prizes } = income.parts;
	const earned = income.value + carryover + granted + moved.sale;
	const transfers = transferBudget.value + moved.sale;
	// Over the cap, the signed wages are still paid.
	const wagePot = wages.value + reserved.wages + Math.max(0, wageLimit.left);
	const rest = earned - transfers - wagePot;
	const cut = Math.abs(objectives);
	// Wages over the cap can take more than the year leaves: the club covers it.
	const cover = Math.max(0, cut - rest);
	const total = earned + cover;
	const club = rest + cover;
	const forbidden =
		wageLimit.by === "league"
			? Math.min(club - cut, Math.max(0, wageCap.value - wagePot))
			: 0;
	return {
		total,
		sources: (
			[
				{ key: "fans", value: fans },
				{ key: "sponsorship", value: sponsorship },
				{ key: "league", value: distribution + prizes },
				{ key: "extra", value: carryover + granted },
				{ key: "sales", value: moved.sale },
				{ key: "cover", value: cover },
			] as const
		).filter(counted),
		pots: [
			{ key: "transfers", value: transfers },
			{ key: "wages", value: wagePot },
			{ key: "club", value: club },
		] as const,
		/** What the club keeps, by reason. */
		club: { running: club - cut - forbidden, cut, forbidden },
		uses: (
			[
				{ pot: "transfers", key: "spent", value: spentOf(finances) },
				{ pot: "transfers", key: "waiting", value: reserved.transfers },
				{ pot: "transfers", key: "free", value: left.transfers },
				{ pot: "wages", key: "players", value: wages.parts.players },
				{ pot: "wages", key: "staff", value: wages.parts.staff },
				{ pot: "wages", key: "waiting", value: reserved.wages },
				{ pot: "wages", key: "free", value: wageLimit.left },
			] as const
		).filter(counted),
	};
}

export type SeasonFlow = ReturnType<typeof seasonFlow>;

/** How a part of a bar is painted. */
export type Tone = "spent" | "waiting" | "free" | "over";

/** The parts of each limit's bar, in order. */
export function limitParts({
	finances,
	limit,
}: {
	finances: CareerFinances;
	limit: "transfers" | "wages";
}) {
	const { moved, wages, reserved, left } = finances;
	const room = limit === "wages" ? finances.wageLimit.left : left.transfers;
	const used =
		limit === "wages"
			? ([
					{ key: "players", tone: "spent", value: wages.parts.players },
					{ key: "staff", tone: "spent", value: wages.parts.staff },
				] as const)
			: ([
					{ key: "transfer", tone: "spent", value: moved.transfer },
					{ key: "buyout", tone: "spent", value: moved.buyout },
					{ key: "release", tone: "spent", value: moved.release },
				] as const);
	const parts = [
		...used,
		{ key: "waiting", tone: "waiting", value: reserved[limit] } as const,
	];
	// What goes over the cap is painted apart, at the end of what is used.
	let under =
		parts.reduce((sum, { value }) => sum + value, 0) + Math.min(0, room);
	return [
		...parts.map((part) => {
			const drawn = Math.max(0, Math.min(part.value, under));
			under -= drawn;
			return { ...part, drawn };
		}),
		room < 0
			? ({ key: "over", tone: "over", value: -room, drawn: -room } as const)
			: ({ key: "free", tone: "free", value: room, drawn: room } as const),
	].filter(counted);
}
