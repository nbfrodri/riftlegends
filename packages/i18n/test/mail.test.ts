import { expect, it } from "vitest";
import en from "../locales/en.json";
import es from "../locales/es.json";

// Plan 56, X1 (#2121): a message says who, what, how much and until when. It
// speaks of real people, so it quotes nobody and gives no reasons.

const PREFIXES = [
	"career.mail.",
	"career.requests.",
	"career.deals.",
	"career.offers.notice",
	"career.extended.asks.",
];
/** Clubs, people, posts, competitions, figures and dates. */
const ALLOWED = [
	...["club", "player", "post", "competition"],
	...["amount", "count", "date"],
];
const isOfMail = (key: string) =>
	PREFIXES.some((prefix) => key.startsWith(prefix));

it.each([
	["es", es],
	["en", en],
] as const)("only says facts in the third person in %s", (_, catalog) => {
	const texts = Object.entries(catalog).filter(([key]) => isOfMail(key));
	for (const prefix of PREFIXES)
		expect(
			texts.some(([key]) => key.startsWith(prefix)),
			prefix,
		).toBe(true);
	for (const [key, text] of texts) {
		for (const [, name] of text.matchAll(/\{\{\s*(\w+)/g))
			expect(ALLOWED, key).toContain(name);
		expect(text, key).not.toMatch(/["«»“”]/);
		expect(text, key).not.toMatch(/\b(porque|ya que|because|since)\b/i);
		expect(text, key).not.toMatch(/\b(yo|mi|quiero|pido|I|my|we|our)\b/);
	}
});
