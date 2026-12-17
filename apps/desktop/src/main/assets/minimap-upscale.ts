import { blur, erode, type Plane, plane, resize } from "./image-filters";
import { decodePng, encodePng, type RgbaImage } from "./png";

// Option B of #1310, «idéntico ampliado»: the minimap ×2, made on the user's
// PC when it is downloaded. The source is cut hard out of a colour key, its
// edge anti-aliased against black and block-compressed, so stretching it
// smears a dark, jagged outline. Like the reference ImageMagick recipe:
//  1. un-matte: the fringe's darkness becomes soft alpha and takes the colour
//     of the art just inside; compression speckles near the cut are flattened;
//  2. alpha ×4 (Lanczos), re-contoured (blur and level), back to ×2; colour ×2;
//  3. a light unsharp.

const luma = (r: number, g: number, b: number) =>
	0.2126 * r + 0.7152 * g + 0.0722 * b;

type PixelFn = (
	a: number,
	b: number,
	c: number,
	d: number,
	e: number,
	f: number,
	g: number,
	h: number,
) => number;

/** A plane from up to eight planes, pixel by pixel. */
const map = (planes: readonly Plane[], f: PixelFn) => {
	const [first] = planes;
	if (!first) throw new Error("No planes");
	const out = plane(first.width, first.height);
	const empty = new Float32Array(out.data.length);
	const [a, b, c, d, e, g, h, k] = Array.from(
		{ length: 8 },
		(_, i) => planes[i]?.data ?? empty,
	) as Float32Array[] as [
		Float32Array,
		Float32Array,
		Float32Array,
		Float32Array,
		Float32Array,
		Float32Array,
		Float32Array,
		Float32Array,
	];
	for (let i = 0; i < out.data.length; i++)
		out.data[i] = f(
			a[i] as number,
			b[i] as number,
			c[i] as number,
			d[i] as number,
			e[i] as number,
			g[i] as number,
			h[i] as number,
			k[i] as number,
		);
	return out;
};

/** Averages each pixel with its neighbours of similar intensity (`-selective-blur`). */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function selectiveBlur(
	colour: readonly [Plane, Plane, Plane],
	where: Plane,
	sigma: number,
	threshold: number,
) {
	const { width, height } = where;
	const radius = Math.ceil(2.5 * sigma);
	const [r, g, b] = colour.map(({ data }) => data) as [
		Float32Array,
		Float32Array,
		Float32Array,
	];
	const out = colour.map((c) => ({ ...c, data: c.data.slice() }));
	const intensity = map(colour, luma).data;
	const side = 2 * radius + 1;
	const weights = new Float32Array(side * side);
	for (let dy = -radius; dy <= radius; dy++)
		for (let dx = -radius; dx <= radius; dx++)
			weights[(dy + radius) * side + dx + radius] = Math.exp(
				-(dx * dx + dy * dy) / (2 * sigma * sigma),
			);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			const i = y * width + x;
			if ((where.data[i] as number) < 0.5) continue;
			const centre = intensity[i] as number;
			let [sr, sg, sb, total] = [0, 0, 0, 0];
			for (let dy = -radius; dy <= radius; dy++) {
				const ny = y + dy;
				if (ny < 0 || ny >= height) continue;
				for (let dx = -radius; dx <= radius; dx++) {
					const nx = x + dx;
					if (nx < 0 || nx >= width) continue;
					const j = ny * width + nx;
					if (Math.abs((intensity[j] as number) - centre) > threshold) continue;
					const w = weights[(dy + radius) * side + dx + radius] as number;
					total += w;
					sr += w * (r[j] as number);
					sg += w * (g[j] as number);
					sb += w * (b[j] as number);
				}
			}
			[sr, sg, sb].forEach((sum, k) => {
				(out[k] as Plane).data[i] = sum / total;
			});
		}
	return out as [Plane, Plane, Plane];
}

/** Step 1: the colour of every pixel and the soft alpha of the art. */
type Rgb = readonly [Plane, Plane, Plane];
const each = (rgb: Rgb, f: (c: Plane, k: number) => Plane) =>
	rgb.map(f) as unknown as Rgb;

function unmatte(rgb: Rgb, mask: Plane) {
	const core = erode(mask, 2);
	const den = blur(core, 1.4);
	const near = each(rgb, (c) =>
		map(
			[
				blur(
					map([c, core], (v, k) => v * k),
					1.4,
				),
				den,
			],
			(n, d) => (d > 0.03 ? n / d : 0),
		),
	);
	const band = map([mask, core, den], (m, k, d) =>
		m > 0.5 && k < 0.5 && d > 0.03 ? 1 : 0,
	);
	const colour0 = each(rgb, (c, k) =>
		map([c, near[k] as Plane, band], (v, n, b) => (b > 0.5 ? n : v)),
	);
	const zone = map([mask, erode(mask, 5)], (m, inner) => m - inner);
	const colour = selectiveBlur(colour0, zone, 2, 0.07);
	const [r, g, b] = rgb;
	const [nr, ng, nb] = near;
	const alpha = map(
		[r, g, b, nr, ng, nb, band, mask],
		(vr, vg, vb, ar, ag, ab, inBand, m) =>
			inBand > 0.5
				? Math.min(1, luma(vr, vg, vb) / Math.max(luma(ar, ag, ab), 0.01))
				: m,
	);
	// Outside the art, the colour of the art nearby, so no black bleeds in.
	const wide = blur(mask, 3);
	const filled = each(colour, (c) =>
		map(
			[
				c,
				blur(
					map([c, mask], (v, m) => v * m),
					3,
				),
				wide,
				mask,
			],
			(v, n, w, m) => (m > 0.5 ? v : w > 0.001 ? n / w : 0),
		),
	);
	return { colour: filled, alpha };
}

const level = (low: number, high: number) => (v: number) =>
	Math.min(1, Math.max(0, (v - low) / (high - low)));

/** The upstream minimap's side: nothing larger is enlarged. */
export const minimapSide = 512;

/** Throws unless the size is the minimap's: square and at most 512 px. */
function assertMinimapSize(width: number, height: number) {
	if (width !== height || width < 1 || width > minimapSide)
		throw new Error(`Not a minimap size: ${width}×${height}`);
}

/** Downloaded PNG in, enlarged PNG out; the size is checked before decoding. */
export function upscaleMinimapPng(png: Buffer): Buffer {
	return encodePng(upscaleMinimap(decodePng(png, minimapSide)));
}

export function upscaleMinimap(source: RgbaImage): RgbaImage {
	const { width, height, data } = source;
	// Before any plane: each one is width × height floats, several at ×4.
	assertMinimapSize(width, height);
	const channel = (k: number) => {
		const p = plane(width, height);
		for (let i = 0; i < p.data.length; i++)
			p.data[i] = (data[i * 4 + k] ?? 0) / 255;
		return p;
	};
	const mask = map([channel(3)], (a) => (a > 0 ? 1 : 0));
	const { colour, alpha } = unmatte([channel(0), channel(1), channel(2)], mask);
	const [w2, h2] = [width * 2, height * 2];
	const contour = level(0.32, 0.68);
	const alpha2 = resize(
		map([blur(resize(alpha, width * 4, height * 4), 1.6)], contour),
		w2,
		h2,
	);
	const sharp = each(colour, (c) => {
		const big = resize(c, w2, h2);
		const soft = blur(big, 0.6);
		return map([big, soft], (v, s) =>
			Math.abs(v - s) > 0.008 ? v + 0.5 * (v - s) : v,
		);
	});
	const out = new Uint8Array(w2 * h2 * 4);
	const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
	const [r, g, b] = sharp.map(({ data }) => data) as [
		Float32Array,
		Float32Array,
		Float32Array,
	];
	for (let i = 0; i < w2 * h2; i++) {
		out[i * 4] = byte(r[i] as number);
		out[i * 4 + 1] = byte(g[i] as number);
		out[i * 4 + 2] = byte(b[i] as number);
		out[i * 4 + 3] = byte(alpha2.data[i] as number);
	}
	return { width: w2, height: h2, data: out };
}
