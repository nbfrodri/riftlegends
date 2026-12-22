import plays from "../../content/real/pro-plays.json";
import { f } from "./band-math";
import type { BandRow } from "./bands";
import type { structureTakes } from "./takes";

type Take = ReturnType<typeof structureTakes>[number];

/** Seconds the baron's buff lasts. */
const BARON_BUFF = 180;

/** Each side's first inhibitor if it falls with its own baron's buff: its players up less the rival's. */
export function buffedFirstInhibitors(takes: readonly Take[]) {
	return (["blue", "red"] as const).flatMap((side) => {
		const own = takes.filter((t) => t.side === side);
		const first = own.find((t) => t.kind === "inhibitor");
		if (!first) return [];
		const buffed = own.some(
			(t) =>
				t.kind === "baron" &&
				t.second <= first.second &&
				first.second - t.second <= BARON_BUFF,
		);
		return buffed ? [first.ours - first.theirs] : [];
	});
}

/**
 * K19 (#1951): the share of those inhibitors that fall with as many players
 * up on both sides, the pros' and the gap between them, squared and over its
 * variance.
 */
export function evenBuffedInhibitors(
	games: readonly { readonly takes: readonly Take[] }[],
) {
	const leads = games.flatMap((g) => buffedFirstInhibitors(g.takes));
	const [more = 0, even = 0, fewer = 0] = plays.firstInhibitors.baron;
	const proCount = more + even + fewer;
	const pro = even / proCount;
	const count = leads.length;
	const share = count ? leads.filter((lead) => lead === 0).length / count : 0;
	const variance = pro * (1 - pro) * (1 / (count || 1) + 1 / proCount);
	return { count, share, pro, squaredErrors: (share - pro) ** 2 / variance };
}

/** The report's row of `evenBuffedInhibitors`. */
export function buffedInhibitorRow(
	games: Parameters<typeof evenBuffedInhibitors>[0],
): BandRow {
	const { count, share, pro, squaredErrors } = evenBuffedInhibitors(games);
	return {
		band: `K19 first inhibitor with baron at equal numbers, % (pro ${f(pro * 100)})`,
		measured: f(share * 100),
		limit: `pro within 4 standard errors (${count} inhibitors)`,
		holds: squaredErrors <= 16,
	};
}
