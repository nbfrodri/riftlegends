import {
	Application,
	Container,
	Graphics,
	Particle,
	ParticleContainer,
	Sprite,
} from "pixi.js";
// Precompiled uniform setters for Electron's script-src 'self'.
import "pixi.js/unsafe-eval";
import {
	drawGrid,
	drawRift,
	glowTexture,
	palette,
	polyline,
	type ScreenEdge,
	STREAK_HEAD,
	streakTexture,
} from "./draw";
import {
	along,
	bases,
	lanes,
	type Point,
	seedParticles,
	stepParticles,
	stretch,
} from "./field";
import { type Floor, floor, hexGrid, litNodes } from "./floor";

/** One PixiJS application behind the main menu (#844). */
export interface MenuScene {
	play(): void;
	pause(): void;
	/** Stops and shows the fixed frame used for reduced motion. */
	still(): void;
	/** The pointer, from -1 to 1 across the window on each axis. */
	point(x: number, y: number): void;
	destroy(): void;
}

const WAVE_EVERY = 6.5;
const WAVE_TRAVEL = 7;
const SWEEP_EVERY = 9;
const SWEEP_TRAVEL = 2.8;
const SWEEP_BAND = 0.14;
const STILL_AT = 4.3;
const PARALLAX = { floor: { x: 14, y: 8 }, motes: { x: 34, y: 20 } };
const grid = hexGrid();
const nodes = litNodes(grid.nodes, 30);

export async function createMenuScene(
	canvas: HTMLCanvasElement,
	context: WebGL2RenderingContext,
): Promise<MenuScene> {
	const app = new Application();
	const host = canvas.parentElement ?? canvas;
	await app.init({
		canvas,
		context,
		preference: "webgl",
		backgroundAlpha: 0,
		antialias: true,
		autoDensity: true,
		resolution: Math.min(window.devicePixelRatio || 1, 2),
		resizeTo: host,
		autoStart: false,
	});
	const colour = palette();
	const glow = glowTexture();
	const streak = streakTexture();

	const ground = new Container();
	const gridLines = new Graphics();
	const sweepLines = new Graphics();
	const rift = new Graphics();
	const waves = new Graphics();
	const lights = new Container({ blendMode: "add" });
	const nodeGlows = nodes.map(() => lights.addChild(new Sprite(glow)));
	const nexuses = (["blue", "red"] as const).map((side) => ({
		side,
		sprite: lights.addChild(
			new Sprite({
				texture: glow,
				anchor: 0.5,
				tint: side === "blue" ? colour.blue : colour.red,
			}),
		),
	}));
	const heads = Array.from({ length: 12 }, () =>
		lights.addChild(new Sprite({ texture: glow, anchor: 0.5 })),
	);
	for (const sprite of nodeGlows) sprite.anchor.set(0.5);
	ground.addChild(gridLines, sweepLines, rift, waves, lights);
	const motes = new ParticleContainer({
		texture: streak,
		blendMode: "add",
		dynamicProperties: { position: true, rotation: true, color: true },
	});
	app.stage.addChild(ground, motes);

	let view: Floor = floor(1, 1);
	let edges: ScreenEdge[] = [];
	let sweepRange = { from: 0, to: 1 };
	let field = seedParticles(1, 1);
	let time = STILL_AT;
	let sweeping = false;
	let still = true;
	let bounds = canvas.getBoundingClientRect();
	const aim = { x: 0, y: 0 };
	const eye = { x: 0, y: 0 };
	let pointer: Point | undefined;

	function layout(width: number, height: number) {
		bounds = canvas.getBoundingClientRect();
		view = floor(width, height);
		gridLines.clear();
		edges = drawGrid(gridLines, view, grid.edges, width, height, colour);
		const sweeps = edges.map((edge) => edge.sweep);
		sweepRange = {
			from: Math.min(...sweeps) - SWEEP_BAND,
			to: Math.max(...sweeps) + SWEEP_BAND,
		};
		rift.clear();
		drawRift(rift, view, colour);
		for (const { side, sprite } of nexuses) {
			const spot = view.place(bases[side]);
			sprite.position.set(spot.x, spot.y);
			sprite.scale.set(0.5 + 1.1 * spot.scale);
		}
		for (const [n, { at }] of nodes.entries()) {
			const spot = view.project(at);
			nodeGlows[n]?.position.set(spot.x, spot.y);
			nodeGlows[n]?.scale.set(0.15 + 0.35 * spot.scale);
		}
		field = seedParticles(width, height);
		motes.removeParticles();
		for (const mote of field)
			motes.addParticle(
				new Particle({
					texture: streak,
					x: mote.x,
					y: mote.y,
					anchorX: 0.5,
					anchorY: STREAK_HEAD,
					scaleX: mote.size * 0.7,
					scaleY: mote.size * 0.75,
					tint: mote.side === "blue" ? colour.blue : colour.red,
				}),
			);
		motes.update();
		if (still) frame(0);
	}

	function drawSweep() {
		const cycle = time % SWEEP_EVERY;
		if (cycle > SWEEP_TRAVEL) {
			if (sweeping) sweepLines.clear();
			sweeping = false;
			return;
		}
		sweeping = true;
		sweepLines.clear();
		const at =
			sweepRange.from +
			((sweepRange.to - sweepRange.from) * cycle) / SWEEP_TRAVEL;
		for (const level of [1, 2, 3]) {
			let any = false;
			for (const edge of edges) {
				const near = 1 - Math.abs(edge.sweep - at) / SWEEP_BAND;
				if (Math.ceil(near * 3) !== level) continue;
				sweepLines
					.moveTo(edge.from.x, edge.from.y)
					.lineTo(edge.to.x, edge.to.y);
				any = true;
			}
			if (any)
				sweepLines.stroke({
					width: 1.5,
					color: colour.action,
					alpha: 0.12 * level,
				});
		}
	}

	function drawWaves() {
		waves.clear();
		let head = 0;
		for (const side of ["blue", "red"] as const) {
			const tint = side === "blue" ? colour.blue : colour.red;
			const latest = Math.floor(time / WAVE_EVERY) * WAVE_EVERY;
			for (const start of [latest, latest - WAVE_EVERY]) {
				const progress = (time - start) / WAVE_TRAVEL;
				if (progress < 0 || progress > 1) continue;
				const fade = Math.sin(Math.PI * progress);
				for (const lane of Object.values(lanes)) {
					const t = side === "blue" ? progress : 1 - progress;
					const back = side === "blue" ? -1 : 1;
					polyline(waves, view, stretch(lane, t + back * 0.16, t)).stroke({
						width: 3,
						color: tint,
						alpha: 0.18 * fade,
					});
					polyline(waves, view, stretch(lane, t + back * 0.05, t, 3)).stroke({
						width: 2,
						color: tint,
						alpha: 0.75 * fade,
					});
					const sprite = heads[head++];
					if (!sprite) continue;
					const spot = view.place(along(lane, t));
					sprite.position.set(spot.x, spot.y);
					sprite.scale.set(0.3 + 0.4 * spot.scale);
					sprite.tint = tint;
					sprite.alpha = fade;
				}
			}
		}
		for (const sprite of heads.slice(head)) sprite.alpha = 0;
	}

	/** Draws the frame at `time`; `dt` seconds move the motes and the eye. */
	function frame(dt: number) {
		const ease = 1 - Math.exp(-dt * 2.5);
		eye.x += (aim.x - eye.x) * ease;
		eye.y += (aim.y - eye.y) * ease;
		ground.position.set(-eye.x * PARALLAX.floor.x, -eye.y * PARALLAX.floor.y);
		motes.position.set(-eye.x * PARALLAX.motes.x, -eye.y * PARALLAX.motes.y);
		for (const [n, { phase, speed }] of nodes.entries()) {
			const glowing = Math.max(0, Math.sin(time * speed + phase));
			if (nodeGlows[n]) nodeGlows[n].alpha = glowing ** 6 * 0.8;
		}
		for (const { side, sprite } of nexuses)
			sprite.alpha =
				0.45 + 0.2 * Math.sin(time * 1.3 + (side === "blue" ? 0 : Math.PI));
		drawSweep();
		drawWaves();
		if (dt > 0) {
			const local = pointer && {
				x: pointer.x - motes.position.x,
				y: pointer.y - motes.position.y,
			};
			stepParticles(field, dt, app.screen.width, app.screen.height, local);
		}
		for (const [n, particle] of motes.particleChildren.entries()) {
			const mote = field[n];
			if (!(mote && particle instanceof Particle)) continue;
			const dx = mote.x - particle.x;
			const dy = mote.y - particle.y;
			if (dt > 0 && Math.abs(dy) < 40 && (dx || dy))
				particle.rotation = Math.atan2(dy, dx) + Math.PI / 2;
			particle.x = mote.x;
			particle.y = mote.y;
			particle.alpha =
				(0.4 + 0.5 * (0.5 + 0.5 * Math.sin(time * 1.7 + mote.phase))) *
				Math.min(mote.size, 1);
		}
	}

	app.renderer.on("resize", layout);
	const observer = new ResizeObserver(() => app.queueResize());
	observer.observe(host);
	app.ticker.add((ticker) => {
		const dt = ticker.deltaMS / 1000;
		time += dt;
		frame(dt);
	});
	layout(app.screen.width, app.screen.height);

	return {
		play() {
			still = false;
			app.start();
		},
		pause() {
			app.stop();
		},
		still() {
			still = true;
			app.stop();
			time = STILL_AT;
			aim.x = aim.y = eye.x = eye.y = 0;
			pointer = undefined;
			layout(app.screen.width, app.screen.height);
			app.render();
		},
		point(x, y) {
			aim.x = x;
			aim.y = y;
			pointer = {
				x: ((x + 1) / 2) * window.innerWidth - bounds.left,
				y: ((y + 1) / 2) * window.innerHeight - bounds.top,
			};
		},
		destroy() {
			observer.disconnect();
			app.renderer.off("resize", layout);
			app.destroy({ removeView: false }, { children: true });
			glow.destroy(true);
			streak.destroy(true);
		},
	};
}
