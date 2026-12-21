import { expect, it } from "vitest";
import plays from "../content/real/pro-plays.json";
import { min } from "../math";
import { CENTRE, fightEvents, nearPro, styled } from "./fixtures/trades";

it("the winner's deaths come first, between the loser's or last as with the pros (#1467)", () => {
	// `pro-plays.json`, `deathOrder`: of the fights from 14:00 where the winner lost
	// players too, by the loser's deaths (2, 3 and 4 or 5).
	const drawn = fightEvents(styled(CENTRE, CENTRE), 12_000).flatMap(
		({ event, losers }) => {
			const sides = event.kills.map((k) => losers.has(k.victim));
			const lost = sides.filter(Boolean).length;
			const traded = sides.length - lost;
			if (traded === 0 || traded >= lost) return [];
			const order =
				sides.lastIndexOf(false) < sides.indexOf(true)
					? 0
					: sides.lastIndexOf(true) < sides.indexOf(false)
						? 2
						: 1;
			return [{ row: min(lost, 4) - 2, order }];
		},
	);
	plays.deathOrder.forEach((row, index) => {
		const pro = row.reduce((sum, n) => sum + n, 0);
		const mine = drawn.filter((fight) => fight.row === index);
		expect(mine.length, `row ${index}`).toBeGreaterThan(150);
		row.forEach((count, order) => {
			const n = mine.filter((fight) => fight.order === order).length;
			nearPro(
				(n * 100) / mine.length,
				(count * 100) / pro,
				mine.length,
				`row ${index}, order ${order}`,
			);
		});
	});
});
