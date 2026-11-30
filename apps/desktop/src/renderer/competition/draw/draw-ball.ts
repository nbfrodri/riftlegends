import { useReducedMotion } from "@rift-legends/ui-kit/lib/use-reduced-motion";
import { animate } from "motion/mini";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { pacing } from "../../draft/broadcast/pacing";

// The travel of each draw ball (plan 33, #714), with FLIP like the swap of
// Roles (#432): the team is already painted where it goes, and `animate`
// brings it there from where it was, with transform and opacity only (S1).
// It rises from its pot tile to the large crest of the stage, then the tile of
// its slot flies from the stage to the slot. A new ball, «Skip», a change to
// reduced motion or closing finishes it at once. Elements go in arrays, as
// in Roles, because the test DOM fails the `instanceof` check of Motion.

type Controls = ReturnType<typeof animate>;

const seconds = (ms: number) => ms / 1000;
const center = (rect: DOMRect) => ({
	x: rect.left + rect.width / 2,
	y: rect.top + rect.height / 2,
});
/** The transform that puts `to` over `from`, scaled by `scale`. */
const from = (rect: DOMRect, to: DOMRect, scale: number) => {
	const a = center(rect);
	const b = center(to);
	return `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${scale})`;
};
const ratio = (a: number, b: number) => (b > 0 ? a / b : 1);

export function useDrawBall(
	root: RefObject<HTMLElement | null>,
	placed: number,
) {
	const reduced = useReducedMotion();
	const running = useRef<Controls[]>([]);
	const pot = useRef<{ team: string; rect: DOMRect } | null>(null);

	const finish = () => {
		for (const controls of running.current) controls.complete();
		running.current = [];
	};
	const finishRef = useRef(finish);
	finishRef.current = finish;

	useEffect(() => {
		if (reduced) finishRef.current();
	}, [reduced]);
	useEffect(() => () => finishRef.current(), []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs after each ball is placed; the pot rect, read once, says which one
	useLayoutEffect(() => {
		const start = pot.current;
		pot.current = null;
		const box = root.current;
		if (!start || reduced || !box) return;
		const team = CSS.escape(start.team);
		const crest = box.querySelector(`[data-stage-crest="${team}"]`);
		const slot = box.querySelector(`[data-placed="${team}"]`);
		const ease = pacing.ease;
		const reveal = { duration: seconds(pacing.drawRevealMs), ease };
		if (crest) {
			const rect = crest.getBoundingClientRect();
			running.current.push(
				animate(
					[crest],
					{
						transform: [
							from(start.rect, rect, ratio(start.rect.height, rect.height)),
							"none",
						],
						opacity: [0.4, 1],
					},
					reveal,
				),
			);
			for (const line of box.querySelectorAll("[data-stage-text]"))
				running.current.push(
					animate(
						[line],
						{ transform: ["translateY(8px)", "none"], opacity: [0, 1] },
						reveal,
					),
				);
		}
		if (slot) {
			const target = slot.getBoundingClientRect();
			const source = crest?.getBoundingClientRect() ?? start.rect;
			const scale = Math.min(
				2,
				Math.max(1, ratio(source.height, target.height)),
			);
			running.current.push(
				animate(
					[slot],
					{
						transform: [from(source, target, scale), "none"],
						opacity: [0, 1],
					},
					{
						duration: seconds(pacing.drawBallMs),
						delay: crest ? seconds(pacing.drawRevealMs) : 0,
						ease,
					},
				),
			);
		}
	}, [placed, reduced, root]);

	return {
		/** Before the ball `team` is placed: finishes the last one and measures where this one starts. */
		draw(team: string | undefined) {
			finish();
			const tile =
				team && !reduced
					? root.current?.querySelector(`[data-team="${CSS.escape(team)}"]`)
					: null;
			pot.current =
				team && tile ? { team, rect: tile.getBoundingClientRect() } : null;
		},
		finish,
	};
}
