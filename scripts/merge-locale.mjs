// merge-locale.mjs BASE OURS THEIRS OUT : three-way merge of an i18n catalog
// (JSON) for ship.sh. Keeps the keys both sides add or change; fails, writing
// nothing, if both sides give one key different values or a file is not JSON.
import { readFileSync, writeFileSync } from "node:fs";

const [base, ours, theirs, out] = process.argv
	.slice(2)
	.map((file, i) =>
		i < 3 ? JSON.parse(readFileSync(file, "utf8") || "{}") : file,
	);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (v) =>
	typeof v === "object" && v !== null && !Array.isArray(v);

function merge(b, o, t, path) {
	if (same(o, t) || same(t, b)) return o;
	if (same(o, b)) return t;
	if (![b ?? {}, o, t].every(isObject))
		throw new Error(`both sides changed ${path}`);
	const result = {};
	for (const key of new Set([...Object.keys(o), ...Object.keys(t)])) {
		const value = merge(b?.[key], o[key], t[key], `${path}.${key}`);
		if (value !== undefined) result[key] = value;
	}
	return result;
}

writeFileSync(
	out,
	`${JSON.stringify(merge(base, ours, theirs, ""), null, "\t")}\n`,
);
