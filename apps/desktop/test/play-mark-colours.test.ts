import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// #1401: the play marks only use colours the theme defines. A utility with an
// unknown colour (such as `text-bg`) compiles to nothing, and the icon then
// takes the light text colour on the light side fill.
const root = join(__dirname, "../../..");
const tokens = new Set(
	[
		...readFileSync(join(root, "packages/ui-kit/tokens.css"), "utf8").matchAll(
			/--color-([a-z-]+):/g,
		),
	].map(([, name = ""]) => name),
);
const files = [
	"apps/desktop/src/renderer/match/rift-plays.tsx",
	"apps/desktop/src/renderer/match/play-icon.tsx",
];
const COLOUR = /\b(?:bg|text|border|fill|stroke)-([a-z][a-z-]*)(?:\/\d+)?\b/g;
// Utilities of the same prefixes that are not colours.
const NOT_COLOUR =
	/^(?:\[|\(|left|right|center|xs|sm|base|lg|xl|\d|clip|none|transparent|current)/;

test.each(files)("%s only uses the theme's colours", (file) => {
	const source = readFileSync(join(root, file), "utf8");
	const unknown = [...source.matchAll(COLOUR)]
		.map(([, name = ""]) => name)
		.filter((name) => !NOT_COLOUR.test(name) && !tokens.has(name));
	expect(unknown).toEqual([]);
});
