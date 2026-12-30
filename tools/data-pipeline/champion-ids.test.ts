import { expect, test } from "vitest";
import { championResolver } from "./normalization.ts";

// Data Dragon and the champion catalogue write one id differently (#1800).
test("a champion gets the id of the catalogue, whichever source names it", () => {
	const { find, check } = championResolver({
		champions: [
			{ id: "Fiddlesticks", name: "Fiddlesticks" },
			{ id: "MonkeyKing", name: "Wukong" },
		],
	});
	expect(find("Fiddlesticks")).toBe("FiddleSticks");
	expect(find("Wukong")).toBe("MonkeyKing");
	const catalogue = championResolver({
		champions: [{ id: "FiddleSticks", name: "Fiddlesticks" }],
	});
	expect(catalogue.find("Fiddlesticks")).toBe("FiddleSticks");
	expect(check).not.toThrow();
});
