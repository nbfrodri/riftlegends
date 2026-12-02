/* The pure part of the main menu backdrop (#844): energy particles and the
   lanes of an abstract Rift. The scene draws them; nothing here touches WebGL.
   Seeded, so the still frame for reduced motion is the same in every run. */

export interface Point {
	x: number;
	y: number;
}

export interface Particle extends Point {
	vx: number;
	vy: number;
	size: number;
	side: "blue" | "red";
	/** Pushed away by the pointer. */
	reactive: boolean;
	phase: number;
}

export const MAX_PARTICLES = 90;
const AREA_PER_PARTICLE = 12_000;
const EDGE = 24;
const PUSH_RADIUS = 150;
const PUSH_SPEED = 240;

export const particleCount = (width: number, height: number) =>
	Math.min(MAX_PARTICLES, Math.round((width * height) / AREA_PER_PARTICLE));

/** mulberry32: a small seeded generator, enough for decoration. */
export function seeded(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

/** Blue particles rise on the left, coral ones on the right, overlapping in the middle. */
export function seedParticles(width: number, height: number, seed = 844) {
	const random = seeded(seed);
	return Array.from({ length: particleCount(width, height) }, (_, n) => {
		const side = n % 2 === 0 ? "blue" : "red";
		const from = side === "blue" ? 0 : 0.4;
		return {
			x: (from + random() * 0.6) * width,
			y: random() * height,
			vx: (random() - 0.5) * 10,
			vy: -(16 + random() * 38),
			size: 0.45 + random() * 0.85,
			side,
			reactive: random() < 0.4,
			phase: random() * Math.PI * 2,
		} satisfies Particle;
	});
}

/** Moves the particles `dt` seconds; `pointer` is in the same pixels. */
export function stepParticles(
	particles: Particle[],
	dt: number,
	width: number,
	height: number,
	pointer?: Point,
) {
	for (const particle of particles) {
		const sway = Math.sin(particle.phase + particle.y * 0.012) * 9;
		particle.x += (particle.vx + sway) * dt;
		particle.y += particle.vy * dt;
		if (pointer && particle.reactive) {
			const dx = particle.x - pointer.x;
			const dy = particle.y - pointer.y;
			const distance = Math.hypot(dx, dy);
			if (distance > 0 && distance < PUSH_RADIUS) {
				const push = (1 - distance / PUSH_RADIUS) * PUSH_SPEED * dt;
				particle.x += (dx / distance) * push;
				particle.y += (dy / distance) * push;
			}
		}
		if (particle.y < -EDGE) particle.y = height + EDGE;
		if (particle.x < -EDGE) particle.x += width + EDGE * 2;
		if (particle.x > width + EDGE) particle.x -= width + EDGE * 2;
	}
}

/* The Rift in map units (0 to 1, y down): blue base near the bottom left, red
   base far at the top right, with Caja's cut corners instead of curves. */
const blue = { x: 0.15, y: 0.85 };
const red = { x: 0.85, y: 0.15 };
export const bases = { blue, red };

export const lanes = {
	top: [
		blue,
		{ x: 0.08, y: 0.72 },
		{ x: 0.08, y: 0.17 },
		{ x: 0.17, y: 0.08 },
		{ x: 0.72, y: 0.08 },
		red,
	],
	mid: [blue, red],
	bot: [
		blue,
		{ x: 0.28, y: 0.92 },
		{ x: 0.83, y: 0.92 },
		{ x: 0.92, y: 0.83 },
		{ x: 0.92, y: 0.28 },
		red,
	],
} satisfies Record<string, Point[]>;

/** The point at `t` (0 to 1) of the way along a polyline. */
export function along(line: Point[], t: number): Point {
	if (t >= 1) return line.at(-1) ?? { x: 0, y: 0 };
	const lengths = line
		.slice(1)
		.map((point, n) =>
			Math.hypot(point.x - (line[n]?.x ?? 0), point.y - (line[n]?.y ?? 0)),
		);
	let left = Math.max(t, 0) * lengths.reduce((a, b) => a + b, 0);
	for (const [n, length] of lengths.entries()) {
		const from = line[n];
		const to = line[n + 1];
		if (!from || !to) break;
		if (left <= length || n === lengths.length - 1) {
			const k = length === 0 ? 0 : Math.min(left / length, 1);
			return {
				x: from.x + (to.x - from.x) * k,
				y: from.y + (to.y - from.y) * k,
			};
		}
		left -= length;
	}
	return line[0] ?? { x: 0, y: 0 };
}

/** The stretch of a polyline between `from` and `to`, as points. */
export function stretch(line: Point[], from: number, to: number, steps = 6) {
	return Array.from({ length: steps + 1 }, (_, n) =>
		along(line, from + ((to - from) * n) / steps),
	);
}
