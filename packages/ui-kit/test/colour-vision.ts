// Colour maths for the token tests: WCAG contrast and how far apart two
// colours look to someone with colour-vision deficiency (plan 32, A4).

const channels = (hex: string) =>
	[1, 3, 5].map(
		(offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
	);

const toLinear = (channel: number) =>
	channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

const linear = (hex: string) =>
	channels(hex).map(toLinear) as [number, number, number];

function luminance([r, g, b]: readonly number[]) {
	return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** WCAG 2 contrast ratio between two `#rrggbb` colours. */
export function contrast(foreground: string, background: string) {
	const a = luminance(linear(foreground));
	const b = luminance(linear(background));
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Machado, Oliveira and Fernandes (2009) at full severity, on linear RGB: the
 * usual simulation of dichromacy.
 */
const DICHROMACY = {
	protanopia: [
		[0.152286, 1.052583, -0.204868],
		[0.114503, 0.786281, 0.099216],
		[-0.003882, -0.048116, 1.051998],
	],
	deuteranopia: [
		[0.367322, 0.860646, -0.227968],
		[0.280085, 0.672501, 0.047413],
		[-0.01182, 0.04294, 0.968881],
	],
	tritanopia: [
		[1.255528, -0.076749, -0.178779],
		[-0.078411, 0.930809, 0.147602],
		[0.004733, 0.691367, 0.3039],
	],
} as const;

export type Dichromacy = keyof typeof DICHROMACY;
export const DICHROMACIES = Object.keys(DICHROMACY) as Dichromacy[];

/** CIELAB (D65) of a linear sRGB colour. */
function lab([r, g, b]: readonly number[]) {
	const [x, y, z] = [
		[0.4124564, 0.3575761, 0.1804375],
		[0.2126729, 0.7151522, 0.072175],
		[0.0193339, 0.119192, 0.9503041],
	].map(
		([kr = 0, kg = 0, kb = 0]) => kr * (r ?? 0) + kg * (g ?? 0) + kb * (b ?? 0),
	);
	const f = (t: number) =>
		t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;
	const [fx, fy, fz] = [
		f((x ?? 0) / 0.95047),
		f(y ?? 0),
		f((z ?? 0) / 1.08883),
	];
	return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function simulate(hex: string, kind: Dichromacy) {
	const colour = linear(hex);
	return DICHROMACY[kind].map((row) =>
		Math.min(
			1,
			Math.max(
				0,
				row.reduce((sum, k, i) => sum + k * (colour[i] ?? 0), 0),
			),
		),
	);
}

/** ΔE (CIE 1976) between two colours as seen with `kind`. */
export function simulatedDifference(a: string, b: string, kind: Dichromacy) {
	const [la, lb] = [lab(simulate(a, kind)), lab(simulate(b, kind))];
	return Math.hypot(...la.map((value, i) => value - (lb[i] ?? 0)));
}
