// Single-channel float filters for the minimap upscale (#1310). Values are
// 0..1, row by row; edges repeat their last pixel.

export interface Plane {
	readonly width: number;
	readonly height: number;
	readonly data: Float32Array;
}

export const plane = (width: number, height: number): Plane => ({
	width,
	height,
	data: new Float32Array(width * height),
});

const clampIndex = (i: number, size: number) =>
	i < 0 ? 0 : i >= size ? size - 1 : i;

/** Adds the row of `source` at `from`, times `weight`, to the row of `out` at `to`. */
function addRow(
	out: Plane,
	to: number,
	source: Float32Array,
	from: number,
	weight: number,
) {
	for (let x = 0; x < out.width; x++)
		out.data[to + x] =
			(out.data[to + x] as number) + weight * (source[from + x] as number);
}

function gaussian(sigma: number) {
	const radius = Math.max(1, Math.ceil(3 * sigma));
	const weights = new Float32Array(2 * radius + 1);
	let total = 0;
	for (let i = 0; i < weights.length; i++) {
		weights[i] = Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma));
		total += weights[i] as number;
	}
	for (let i = 0; i < weights.length; i++)
		weights[i] = (weights[i] as number) / total;
	return { radius, weights };
}

/** A Gaussian blur, separable. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function blur({ width, height, data }: Plane, sigma: number): Plane {
	const { radius, weights } = gaussian(sigma);
	const across = new Float32Array(data.length);
	for (let y = 0; y < height; y++) {
		const row = y * width;
		for (let x = 0; x < width; x++) {
			let sum = 0;
			for (let k = -radius; k <= radius; k++) {
				const i = x + k < 0 ? 0 : x + k >= width ? width - 1 : x + k;
				sum += (weights[k + radius] as number) * (data[row + i] as number);
			}
			across[row + x] = sum;
		}
	}
	const out = plane(width, height);
	for (let y = 0; y < height; y++)
		for (let k = -radius; k <= radius; k++) {
			const w = weights[k + radius] as number;
			const from = clampIndex(y + k, height) * width;
			addRow(out, y * width, across, from, w);
		}
	return out;
}

/** The minimum over a disc of `radius` pixels: an erosion of a mask. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function erode({ width, height, data }: Plane, radius: number): Plane {
	const offsets: [number, number][] = [];
	for (let dy = -radius; dy <= radius; dy++)
		for (let dx = -radius; dx <= radius; dx++)
			if (dx * dx + dy * dy <= radius * radius + radius) offsets.push([dx, dy]);
	const out = plane(width, height);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			let least = 1;
			for (const [dx, dy] of offsets) {
				const value = data[
					clampIndex(y + dy, height) * width + clampIndex(x + dx, width)
				] as number;
				if (value < least) {
					least = value;
					if (least <= 0) break;
				}
			}
			out.data[y * width + x] = least;
		}
	return out;
}

const lanczos = (x: number) => {
	if (x === 0) return 1;
	if (Math.abs(x) >= 3) return 0;
	const p = Math.PI * x;
	return (3 * Math.sin(p) * Math.sin(p / 3)) / (p * p);
};

/** For each output pixel along one axis, its source pixels and weights, flat. */
function taps(from: number, to: number) {
	const scale = to / from;
	const stretch = Math.max(1, 1 / scale);
	const support = 3 * stretch;
	const count = 2 * Math.ceil(support) + 1;
	const indices = new Int32Array(to * count);
	const weights = new Float32Array(to * count);
	for (let i = 0; i < to; i++) {
		const centre = (i + 0.5) / scale - 0.5;
		const first = Math.floor(centre - support) + 1;
		let total = 0;
		for (let k = 0; k < count; k++) {
			const j = first + k;
			const w = j > centre + support ? 0 : lanczos((j - centre) / stretch);
			indices[i * count + k] = clampIndex(j, from);
			weights[i * count + k] = w;
			total += w;
		}
		for (let k = 0; k < count; k++)
			weights[i * count + k] = (weights[i * count + k] as number) / total;
	}
	return { count, indices, weights };
}

/** A Lanczos (3 lobes) resize to `width`×`height`, separable. */
export function resize(source: Plane, width: number, height: number): Plane {
	const across = taps(source.width, width);
	const down = taps(source.height, height);
	const middle = new Float32Array(width * source.height);
	for (let y = 0; y < source.height; y++) {
		const row = y * source.width;
		for (let x = 0; x < width; x++) {
			let sum = 0;
			for (let k = 0; k < across.count; k++) {
				const t = x * across.count + k;
				sum +=
					(across.weights[t] as number) *
					(source.data[row + (across.indices[t] as number)] as number);
			}
			middle[y * width + x] = sum;
		}
	}
	const out = plane(width, height);
	for (let y = 0; y < height; y++)
		for (let k = 0; k < down.count; k++) {
			const t = y * down.count + k;
			const w = down.weights[t] as number;
			if (w === 0) continue;
			const from = (down.indices[t] as number) * width;
			addRow(out, y * width, middle, from, w);
		}
	return out;
}
