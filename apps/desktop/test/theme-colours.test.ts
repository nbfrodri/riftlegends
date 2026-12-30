import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// Scan literal utilities, including variants and shared class strings outside
// JSX. Unknown colours silently generate no CSS (#1401, #1547).
const root = join(__dirname, "../../..");
const theme = readFileSync(join(root, "packages/ui-kit/tokens.css"), "utf8");
const tokens = new Set(
	[...theme.matchAll(/--color-([\w-]+):/g)].map(([, name]) => name),
);
const utility =
	/(?:^|[\s"'`!:])((?:bg|text|border|fill|stroke)-([a-z][\w-]*))(?=[\s"'`!/]|$)/g;
const otherUtilities =
	/^(?:bg-linear-to-r|text-(?:left|right|center|balance|pretty|xs|sm|base|lg|xl|table)|border-(?:[tblry](?:-0)?|collapse|separate|dashed|spacing-[\w-]+)|fill-none)$/;
const builtIn = new Set([
	"black",
	"white",
	"transparent",
	"current",
	"inherit",
]);

test("renderer and UI kit colour utilities have theme tokens", () => {
	const unknown = new Set<string>();
	for (const file of globSync(
		[
			"apps/desktop/src/renderer/**/*.{ts,tsx}",
			"packages/ui-kit/components/**/*.{ts,tsx}",
		],
		{ cwd: root },
	)) {
		const source = readFileSync(join(root, file), "utf8");
		for (const [, candidate = "", name = ""] of source.matchAll(utility)) {
			if (otherUtilities.test(candidate)) continue;
			const colour = candidate.startsWith("border-")
				? name.replace(/^[trblxy]-/, "")
				: name;
			if (!builtIn.has(colour) && !tokens.has(colour))
				unknown.add(`${file}: ${candidate}`);
		}
	}
	expect([...unknown]).toEqual([]);
});
