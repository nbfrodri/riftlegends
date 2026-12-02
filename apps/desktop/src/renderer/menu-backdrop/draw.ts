import { Color, type Graphics, Texture } from "pixi.js";
import { along, lanes, type Point } from "./field";
import type { Edge, Floor } from "./floor";

/* Static drawing for the menu backdrop (#844): soft-light textures painted on
   a 2D canvas once, the hextech grid and the line map of the Rift. */

export interface Palette {
	blue: number;
	red: number;
	action: number;
}

const token = (name: string) => {
	const value = getComputedStyle(document.documentElement)
		.getPropertyValue(name)
		.trim();
	return new Color(value || "white").toNumber();
};

/** The Caja tokens, so the colour-blind palette also turns the red side orange. */
export const palette = (): Palette => ({
	blue: token("--color-side-blue"),
	red: token("--color-side-red"),
	action: token("--color-action"),
});

function paint(width: number, height: number, draw: CanvasPaint) {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d");
	if (context) draw(context);
	return Texture.from(canvas);
}
type CanvasPaint = (context: CanvasRenderingContext2D) => void;

/** A white dot that fades to nothing at its edge. */
export const glowTexture = () =>
	paint(64, 64, (context) => {
		const light = context.createRadialGradient(32, 32, 0, 32, 32, 32);
		light.addColorStop(0, "rgba(255,255,255,1)");
		light.addColorStop(0.2, "rgba(255,255,255,0.55)");
		light.addColorStop(1, "rgba(255,255,255,0)");
		context.fillStyle = light;
		context.fillRect(0, 0, 64, 64);
	});

/** A bright head at the top and a soft tail below it: a mote with its trail. */
export const STREAK_HEAD = 10 / 96;
export const streakTexture = () =>
	paint(20, 96, (context) => {
		const tail = context.createLinearGradient(0, 10, 0, 96);
		tail.addColorStop(0, "rgba(255,255,255,0.5)");
		tail.addColorStop(1, "rgba(255,255,255,0)");
		context.fillStyle = tail;
		context.beginPath();
		context.moveTo(7, 10);
		context.lineTo(13, 10);
		context.lineTo(10.5, 96);
		context.lineTo(9.5, 96);
		context.fill();
		const head = context.createRadialGradient(10, 10, 0, 10, 10, 10);
		head.addColorStop(0, "rgba(255,255,255,1)");
		head.addColorStop(0.35, "rgba(255,255,255,0.5)");
		head.addColorStop(1, "rgba(255,255,255,0)");
		context.fillStyle = head;
		context.fillRect(0, 0, 20, 20);
	});

/** Traces a polyline of the Rift map. */
export function polyline(graphics: Graphics, view: Floor, points: Point[]) {
	for (const [n, point] of points.entries()) {
		const { x, y } = view.place(point);
		if (n === 0) graphics.moveTo(x, y);
		else graphics.lineTo(x, y);
	}
	return graphics;
}

export interface ScreenEdge {
	from: Point;
	to: Point;
	/** Position across the floor that the light sweep follows. */
	sweep: number;
}

const DEPTH_BANDS = 8;

/** Draws the grid, fading with depth, and returns its on-screen edges. */
export function drawGrid(
	graphics: Graphics,
	view: Floor,
	edges: Edge[],
	width: number,
	height: number,
	colour: Palette,
) {
	const bands: ScreenEdge[][] = Array.from({ length: DEPTH_BANDS }, () => []);
	const all: ScreenEdge[] = [];
	for (const edge of edges) {
		const from = view.project(edge.from);
		const to = view.project(edge.to);
		const outside =
			Math.max(from.x, to.x) < 0 ||
			Math.min(from.x, to.x) > width ||
			Math.max(from.y, to.y) < 0 ||
			Math.min(from.y, to.y) > height;
		if (outside) continue;
		const middle = {
			x: (edge.from.x + edge.to.x) / 2,
			y: (edge.from.y + edge.to.y) / 2,
		};
		const screen = { from, to, sweep: middle.x * 0.6 - middle.y };
		all.push(screen);
		const band = Math.floor(Math.min(from.scale, 0.999) * DEPTH_BANDS);
		bands[Math.max(band, 0)]?.push(screen);
	}
	for (const [band, list] of bands.entries()) {
		for (const { from, to } of list)
			graphics.moveTo(from.x, from.y).lineTo(to.x, to.y);
		const depth = (band + 1) / DEPTH_BANDS;
		graphics.stroke({
			width: 1,
			color: colour.action,
			alpha: 0.025 + 0.13 * depth * depth,
		});
	}
	return all;
}

const cut = 0.06;
const border = [
	{ x: cut, y: 0 },
	{ x: 1 - cut, y: 0 },
	{ x: 1, y: cut },
	{ x: 1, y: 1 - cut },
	{ x: 1 - cut, y: 1 },
	{ x: cut, y: 1 },
	{ x: 0, y: 1 - cut },
	{ x: 0, y: cut },
	{ x: cut, y: 0 },
];
const river = [
	{ x: 0.2, y: 0.2 },
	{ x: 0.4, y: 0.36 },
	{ x: 0.6, y: 0.64 },
	{ x: 0.8, y: 0.8 },
];
const blueBase = [
	{ x: 0, y: 0.68 },
	{ x: 0.2, y: 0.68 },
	{ x: 0.32, y: 0.8 },
	{ x: 0.32, y: 1 },
];
const redBase = blueBase.map(({ x, y }) => ({ x: 1 - x, y: 1 - y }));
const towers = [0.2, 0.34, 0.66, 0.8];

/** The line map: outline, river, both bases, three lanes and their towers. */
export function drawRift(graphics: Graphics, view: Floor, colour: Palette) {
	polyline(graphics, view, border).stroke({
		width: 1,
		color: colour.action,
		alpha: 0.24,
	});
	polyline(graphics, view, river).stroke({
		width: 6,
		color: colour.action,
		alpha: 0.05,
	});
	for (const [base, tint] of [
		[blueBase, colour.blue],
		[redBase, colour.red],
	] as const)
		polyline(graphics, view, base).stroke({
			width: 1.5,
			color: tint,
			alpha: 0.3,
		});
	for (const lane of Object.values(lanes)) {
		polyline(graphics, view, lane).stroke({
			width: 8,
			color: colour.action,
			alpha: 0.06,
		});
		polyline(graphics, view, lane).stroke({
			width: 1.5,
			color: colour.action,
			alpha: 0.34,
		});
	}
	for (const lane of Object.values(lanes))
		for (const t of towers) {
			const at = view.place(along(lane, t));
			const size = 4 * at.scale + 1.5;
			graphics
				.poly([
					at.x,
					at.y - size,
					at.x + size,
					at.y,
					at.x,
					at.y + size,
					at.x - size,
					at.y,
				])
				.fill({ color: t < 0.5 ? colour.blue : colour.red, alpha: 0.45 });
		}
}
