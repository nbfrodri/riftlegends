import fc from "fast-check";
import { expect, test } from "vitest";
import { parseStaffPhotoUrl, staffPhotosSchema } from "../draft/real-photos";

const base =
	"https://static.wikia.nocookie.net/lolesports_gamepedia_en/images/8/8b/";
const url = `${base}Star_2025_Summer.png`;

test("an encoded separator never becomes part of a filename", () => {
	fc.assert(
		fc.property(
			fc.string(),
			fc.constantFrom("%2F", "%5c", "%252f", "%255C"),
			(prefix, separator) => {
				expect(
					parseStaffPhotoUrl(`${base}${prefix}${separator}profile.png`),
				).toBeUndefined();
			},
		),
	);
});

test("only original Leaguepedia PNG, JPEG and WebP files on the exact CDN", () => {
	for (const file of [
		"Star.jpg",
		"Star.JPEG",
		"Star_2025_Summer.png",
		"A-B.webp",
		"%C3%89toile.png",
	])
		expect(parseStaffPhotoUrl(base + file)?.href).toBe(base + file);
	for (const bad of [
		url.replace("https", "http"),
		url.replace("//", "//user@"),
		url.replace(".net", ".net.evil"),
		url.replace(".net", ".net:443"),
		`${url}?`,
		`${url}#x`,
		`${url}\n`,
		url.replace("_en", "_es"),
		url.replace("/8/8b", "/a/8b"),
		url.replace("/8b/", "/8z/"),
		`${url}/revision/latest`,
		...[
			"../A",
			"A/B",
			"A%2fB",
			"A%5CB",
			"A%252FB",
			"A%2eB",
			"A\\B",
			"X_(Name)",
			"X_%28Name%29",
		].map((x) => `${base + x}.png`),
		`${base}A.svg`,
		`${base}A.gif`,
	])
		expect(parseStaffPhotoUrl(bad), bad).toBeUndefined();
});

test("staff photo metadata accepts an empty manifest and requires unique staff ids", () => {
	const provenance = {
		source: "Leaguepedia",
		endpoint: "https://lol.fandom.com/api.php",
		retrievedAt: "2026-12-21T00:00:00Z",
		note: "Profiles",
	};
	const photo = {
		staff: "Star",
		url,
		mime: "image/png",
		size: 123,
		sha256: "1".repeat(64),
	};
	const valid = (photos: unknown[]) =>
		staffPhotosSchema.safeParse({ provenance, photos }).success;
	expect(valid([])).toBe(true);
	expect(valid([photo])).toBe(true);
	expect(valid([photo, { ...photo, url: `${base}Other.png` }])).toBe(false);
	for (const change of [
		{ staff: "" },
		{ size: 2097153 },
		{ mime: "image/gif" },
		{ sha256: "bad" },
		{ url: "https://static.lolesports.com/players/X.png" },
		{ player: "Star" },
	])
		expect(valid([{ ...photo, ...change }])).toBe(false);
});
