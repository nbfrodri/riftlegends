import type { PlayerContract } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { type Fact, playToTheEnd } from "../career.fixtures";
import { enrich, marketCareer, offerBy } from "../market.fixtures";
import { saveCareer } from "../saved-career";
import { mailOf } from "./mail.fixtures";

// Plan 56, E6 (#2121): looking at the mail changes nothing, over a season and
// the preseason after it.

function play(isRead: boolean) {
	const game = marketCareer();
	let waited = 0;
	const read = () => {
		if (isRead) waited += mailOf(game).length;
	};
	enrich(game, "shoal");
	const facts: Fact[] = offerBy(game, {
		from: "shoal",
		player: "forge-sub" as PlayerContract["player"],
		fee: 1_000,
		salary: 900_000,
		years: 2,
	});
	read();
	const watched = {
		...game,
		send: (kind: string, payload: object) => {
			const sent = game.send(kind, payload);
			read();
			return sent;
		},
	};
	facts.push(...playToTheEnd(watched, "forge"));
	facts.push(...watched.send("career.nextSeason", {}));
	return { facts, waited, saved: saveCareer(game.session().state) };
}

it("the same season, facts and saved bytes, with and without reading it", () => {
	const read = play(true);
	const unread = play(false);
	expect(read.waited).toBeGreaterThan(0);
	expect(read.facts).toEqual(unread.facts);
	expect(JSON.stringify(read.saved)).toBe(JSON.stringify(unread.saved));
});
