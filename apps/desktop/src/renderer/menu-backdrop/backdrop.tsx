import { useReducedMotion } from "@rift-legends/ui-kit/lib/use-reduced-motion";
import { useEffect, useRef, useState } from "react";
import type { MenuScene } from "./scene";

/** The main menu backdrop (#834, #844): the CSS layers, and over them a PixiJS
    scene that plays only while the window is visible and motion is allowed.
    With reduced motion it is a still frame; without WebGL, only the CSS. */
export function MenuBackdrop() {
	const canvas = useRef<HTMLCanvasElement>(null);
	const [scene, setScene] = useState<MenuScene>();
	const reduced = useReducedMotion();

	useEffect(() => {
		const element = canvas.current;
		const context = element?.getContext("webgl2", {
			alpha: true,
			antialias: true,
			premultipliedAlpha: true,
			stencil: true,
		});
		if (!element || !context) return;
		let disposed = false;
		let made: MenuScene | undefined;
		import("./scene")
			.then(({ createMenuScene }) => createMenuScene(element, context))
			.then((ready) => {
				if (disposed) return ready.destroy();
				made = ready;
				setScene(ready);
			})
			.catch((error) => console.warn("Menu backdrop unavailable", error));
		return () => {
			disposed = true;
			made?.destroy();
		};
	}, []);

	useEffect(() => {
		if (!scene) return;
		if (reduced) return scene.still();
		const show = () => (document.hidden ? scene.pause() : scene.play());
		const follow = (event: PointerEvent) =>
			scene.point(
				(event.clientX / window.innerWidth) * 2 - 1,
				(event.clientY / window.innerHeight) * 2 - 1,
			);
		show();
		document.addEventListener("visibilitychange", show);
		window.addEventListener("pointermove", follow);
		return () => {
			document.removeEventListener("visibilitychange", show);
			window.removeEventListener("pointermove", follow);
		};
	}, [scene, reduced]);

	return (
		<div aria-hidden="true" className="menu-backdrop">
			<div className="menu-glow" />
			<div className="menu-band" />
			<canvas ref={canvas} className="menu-canvas" />
		</div>
	);
}
