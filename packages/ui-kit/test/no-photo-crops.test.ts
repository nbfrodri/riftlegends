import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// #2066: only `FramedPhoto` decides what shows of a person's photo, from where
// the head is, and `TeamPhoto` of several together (#1723). A screen gives them
// a slot; it never crops, moves or enlarges a photo.
const root = fileURLToPath(
	new URL("../../../apps/desktop/src/renderer/", import.meta.url),
);
const FRAMES = ["assets/framed-photo.tsx", "assets/team-photo.tsx"];
/** Who may ask for the address of a photo: to frame it, or to know if any. */
const READERS = [
	"assets/index.tsx",
	"careers/history/champions-photo.tsx",
	"careers/news/cover-parts.tsx",
	"database/card/person-photo.tsx",
	"draft/board/player-card.tsx",
	"market/value-in-card.tsx",
];

const photoTag =
	/<(?:FramedPhoto|PersonPhoto|PersonFace|Face|PlayerPortrait|TeamPhoto)\b(?:=>|[^>])*?\/>/gs;
// Bigger than its place, moved out of it, or with a fit or a gap of its own.
const crop =
	/object-[a-z]|scale-|translate-|(?<![\w-])-(?:top|left|right|bottom|inset|m[trblxy]?)-|(?<![\w-])(?:top|left|right|bottom|inset(?:-[xy])?|m[trblxy]?)-\[-|(?<![\w-])p[trblxy]?-|(?<![\w-])(?:[hw]|size)-\[(?:1\d\d|[2-9]\d\d)(?:\.\d+)?%\]/;

const fraction = /(?<![\w-])(?:[hw]|size)-(\d+)\/(\d+)/g;

const isCrop = (tag: string) =>
	crop.test(tag) ||
	[...tag.matchAll(fraction)].some(([, part, of]) => Number(part) > Number(of));

const files = globSync("**/*.{ts,tsx}", { cwd: root })
	.map((path) => path.replaceAll("\\", "/"))
	.filter((path) => !path.includes(".test."));
const read = (path: string) => readFileSync(join(root, path), "utf8");

const crops = (source: string) =>
	[...source.matchAll(photoTag)].map(([tag]) => tag).filter(isCrop);

test("the guard sees a crop, and lets a slot be", () => {
	const photo = (classes: string) =>
		`<PersonPhoto id={id} className="${classes}" />`;
	for (const classes of [
		"absolute top-[-11%] h-[168%] w-full",
		"absolute -left-4 size-full",
		"size-full object-cover object-top",
		"size-full scale-150",
		"size-[150%]",
		"size-full mt-[-10px]",
		"h-3/2 w-full",
	])
		expect(crops(photo(classes)), classes).toHaveLength(1);
	const withHandler = `<PersonPhoto onError={() => fail(id)} className="scale-150" />`;
	expect(crops(withHandler)).toHaveLength(1);
	expect(crops(photo("absolute inset-0 size-full"))).toEqual([]);
	expect(crops(photo("h-2/3 w-full mt-[10px]"))).toEqual([]);
	expect(crops(photo("h-[88px] w-[62%] min-h-0"))).toEqual([]);
});

test("no screen crops the photo of a person by itself", () => {
	expect(files.length).toBeGreaterThan(100);
	expect(files.flatMap((path) => crops(read(path)))).toEqual([]);
});

test("a photo's address only goes to its frame", () => {
	const readers = files.filter((path) =>
		/\busePlayerPhotos\b|\busePersonPhotos?\b|\bheadIn\b/.test(read(path)),
	);
	expect(readers.sort()).toEqual([...READERS, ...FRAMES].sort());
	for (const path of READERS) expect(read(path), path).not.toMatch(/<img\b/);
});
