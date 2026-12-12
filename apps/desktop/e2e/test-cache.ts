import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { deflateSync } from "node:zlib";
import fictional from "../../../packages/core/content/champions.json";
import champions from "../../../packages/core/content/real/champions/champions.json";
import {
	catalogPath,
	communityFiles,
	portraitFile,
	ultPath,
} from "../src/main/assets/catalog";
import { encodePng } from "../src/main/assets/png";
import { minimapPath } from "../src/shared/rift-elements";

const crcTable = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});
const crc32 = (bytes: Buffer) => {
	let c = 0xffffffff;
	for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
};

/** A 64×64 PNG: a coloured disc on a dark ground, a stand-in for an R icon. */
function ultimateIcon(index: number) {
	const hue = (index * 47) % 360;
	const rows = Buffer.alloc(64 * (1 + 64 * 3));
	for (let y = 0; y < 64; y++) {
		const row = y * (1 + 64 * 3);
		for (let x = 0; x < 64; x++) {
			const inside = (x - 32) ** 2 + (y - 32) ** 2 < 26 ** 2;
			const channel = (offset: number) =>
				inside
					? Math.round(150 + 90 * Math.cos(((hue + offset) * Math.PI) / 180))
					: 24;
			rows.set([channel(0), channel(120), channel(240)], row + 1 + x * 3);
		}
	}
	const chunk = (type: string, data: Buffer) => {
		const body = Buffer.concat([Buffer.from(type), data]);
		const out = Buffer.alloc(body.length + 8);
		out.writeUInt32BE(data.length, 0);
		body.copy(out, 4);
		out.writeUInt32BE(crc32(body), body.length + 4);
		return out;
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(64, 0);
	header.writeUInt32BE(64, 4);
	header.set([8, 2, 0, 0, 0], 8);
	return Buffer.concat([
		Buffer.from("89504e470d0a1a0a", "hex"),
		chunk("IHDR", header),
		chunk("IDAT", deflateSync(rows)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

/** A square stand-in for the minimap: a lane cross on a transparent ground. */
function groundOf(size: number) {
	const data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const lane =
				Math.abs(x - y) < size / 20 || Math.abs(x + y - size) < size / 20;
			const inside =
				x > size / 20 &&
				y > size / 20 &&
				x < size - size / 20 &&
				y < size - size / 20;
			data.set(
				lane ? [120, 130, 90, 255] : inside ? [40, 70, 60, 255] : [0, 0, 0, 0],
				(y * size + x) * 4,
			);
		}
	return encodePng({ width: size, height: size, data });
}

/** Installs an offline catalog with generated placeholders in an isolated profile. */
export async function installTestCache(
	profile: string,
	{
		ultimates = false,
		minimap = false,
	}: {
		/** Also lists the fictional champions and gives each an ultimate icon (#1183). */
		ultimates?: boolean;
		/** Also an enlarged 1024×1024 minimap, as the cache keeps it (#1310). */
		minimap?: boolean;
	} = {},
) {
	const version = "16.23";
	const source = join(profile, "assets", "cdragon");
	const ids = [
		...champions.map(({ id }) => id),
		...(ultimates ? fictional.map(({ id }) => id) : []),
	];
	const entries = ids.map((id, i) => ({
		id,
		key: i + 1,
		name: id,
		title: id,
		classes: ["fighter" as const],
	}));
	const files: Record<string, { size: number; sha256: string }> = {};
	async function file(path: string, bytes: Buffer) {
		const target = join(source, version, path);
		await mkdir(dirname(target), { recursive: true });
		await writeFile(target, bytes);
		files[path] = {
			size: bytes.length,
			sha256: createHash("sha256").update(bytes).digest("hex"),
		};
	}
	const pixel = Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=",
		"base64",
	);
	for (const locale of ["en", "es"] as const)
		await file(catalogPath(locale), Buffer.from(JSON.stringify(entries)));
	for (const entry of entries)
		await file(portraitFile(version, entry).path, pixel);
	if (ultimates)
		for (const [i, entry] of entries.entries())
			await file(ultPath(entry), ultimateIcon(i));
	for (const { path } of communityFiles)
		await file(
			path,
			path.endsWith(".svg")
				? Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
				: pixel,
		);
	if (minimap) await file(minimapPath(), groundOf(1024));
	await writeFile(
		join(source, version, "manifest.json"),
		JSON.stringify({
			version,
			...(ultimates && { ults: true }),
			...(minimap && { minimap: 2 }),
			files,
		}),
	);
	await writeFile(join(source, "current.json"), JSON.stringify({ version }));
}
