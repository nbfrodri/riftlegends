import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const core = fileURLToPath(new URL("..", import.meta.url));

// Production sources only: tests, fixtures, scripts and benches may reach
// across folders, and the root files (`index.ts`, `version.ts`) wire everything.
const isSource = (file: string) =>
	file.endsWith(".ts") &&
	!/(\.test|\.bench|\.script)\.ts$/.test(file) &&
	!/(^|[\\/])(test|fixtures|node_modules)[\\/]/.test(file) &&
	!/fixture/.test(file) &&
	file.includes(sep);

const folderOf = (file: string) => file.split(sep)[0] ?? "";

function folderEdges(): Map<string, Map<string, string>> {
	const edges = new Map<string, Map<string, string>>();
	const files = readdirSync(core, { recursive: true, encoding: "utf8" }).filter(
		isSource,
	);
	for (const file of files) {
		const text = readFileSync(join(core, file), "utf8");
		for (const [, specifier] of text.matchAll(
			/(?:from\s+|import\s*\(?\s*)["'](\.[^"']*)["']/g,
		)) {
			if (!specifier) continue;
			const target = relative(core, resolve(core, dirname(file), specifier));
			const from = folderOf(file);
			const to = folderOf(target);
			if (!to.includes(".") && to !== from && target.includes(sep)) {
				const known = edges.get(from) ?? new Map<string, string>();
				known.set(to, known.get(to) ?? `${file} imports ${specifier}`);
				edges.set(from, known);
			}
		}
	}
	return edges;
}

function findCycle(edges: Map<string, Map<string, string>>): string[] | null {
	const state = new Map<string, "open" | "done">();
	const path: string[] = [];
	const visit = (node: string): string[] | null => {
		state.set(node, "open");
		path.push(node);
		for (const next of edges.get(node)?.keys() ?? []) {
			if (state.get(next) === "open") {
				return [...path.slice(path.indexOf(next)), next];
			}
			if (!state.has(next)) {
				const cycle = visit(next);
				if (cycle) return cycle;
			}
		}
		path.pop();
		state.set(node, "done");
		return null;
	};
	for (const node of edges.keys()) {
		if (!state.has(node)) {
			const cycle = visit(node);
			if (cycle) return cycle;
		}
	}
	return null;
}

test("core folders do not import each other in a cycle", () => {
	expect(findCycle(folderEdges())).toBeNull();
});

test("match does not depend on ai", () => {
	expect(folderEdges().get("match")?.get("ai")).toBeUndefined();
});
