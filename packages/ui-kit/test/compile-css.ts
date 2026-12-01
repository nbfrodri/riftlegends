import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "tailwindcss";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);

/** The ui-kit stylesheet compiled by Tailwind with only `candidates` as utilities. */
export async function compileUiKit(candidates: string[]): Promise<string> {
	const read = (path: string) => ({
		path,
		base: dirname(path),
		content: readFileSync(path, "utf8"),
	});
	const compiler = await compile(
		readFileSync(join(root, "styles.css"), "utf8"),
		{
			base: root,
			loadStylesheet: async (id, base) => {
				if (id === "tailwindcss")
					return read(require.resolve("tailwindcss/index.css"));
				if (id.startsWith("./")) return read(join(base, id));
				// Fonts do not matter here.
				return { path: id, base, content: "" };
			},
		},
	);
	return compiler.build(candidates);
}

/** Collapses whitespace so a rule reads on one line. */
export const flat = (css: string) => css.replace(/\s+/g, " ");
