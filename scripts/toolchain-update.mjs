// Bumps the Node and pnpm pins to the latest versions given, within the same
// major only (#1446). Used by .github/workflows/toolchain-update.yml.
// Usage: node scripts/toolchain-update.mjs --root <dir> --node <x.y.z> --pnpm <x.y.z>
// Prints one line per bumped tool; prints nothing when nothing changes.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
	options: {
		root: { type: "string", default: "." },
		node: { type: "string" },
		pnpm: { type: "string" },
	},
});

function parse(version) {
	if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
		throw new Error(`Not a major.minor.patch version: ${version}`);
	}
	return version.split(".").map(Number);
}

function isNewerInSameMajor(current, candidate) {
	const [a, b] = [parse(current), parse(candidate)];
	if (a[0] !== b[0]) return false;
	return b[1] > a[1] || (b[1] === a[1] && b[2] > a[2]);
}

function pinned(text, pattern, file) {
	const version = pattern.exec(text)?.[1];
	if (!version) throw new Error(`No pin found in ${file}`);
	return version;
}

const misePath = join(values.root, "mise.toml");
const packagePath = join(values.root, "package.json");
let mise = readFileSync(misePath, "utf8");
let manifest = readFileSync(packagePath, "utf8");

const nodePin = /^node = "([^"]+)"$/m;
const pnpmPin = /^pnpm = "([^"]+)"$/m;
const managerPin = /"packageManager": "pnpm@([^"]+)"/;

const node = pinned(mise, nodePin, "mise.toml");
const pnpm = pinned(mise, pnpmPin, "mise.toml");
const manager = pinned(manifest, managerPin, "package.json");
if (manager !== pnpm) {
	throw new Error(
		`pnpm differs: mise.toml has ${pnpm}, package.json has ${manager}`,
	);
}

const lines = [];
if (isNewerInSameMajor(node, values.node)) {
	mise = mise.replace(nodePin, `node = "${values.node}"`);
	lines.push(`Node ${node} -> ${values.node}`);
}
if (isNewerInSameMajor(pnpm, values.pnpm)) {
	mise = mise.replace(pnpmPin, `pnpm = "${values.pnpm}"`);
	manifest = manifest.replace(
		managerPin,
		`"packageManager": "pnpm@${values.pnpm}"`,
	);
	lines.push(`pnpm ${pnpm} -> ${values.pnpm}`);
}

if (lines.length > 0) {
	writeFileSync(misePath, mise);
	writeFileSync(packagePath, manifest);
	process.stdout.write(`${lines.join("\n")}\n`);
}
