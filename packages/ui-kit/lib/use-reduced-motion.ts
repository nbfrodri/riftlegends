import { useSyncExternalStore } from "react";

/* Reduced motion comes from the system or, with "Reduce motion: Always" in
   Settings, from data-motion="reduce" on <html> (plan 32, A1 and A2). The CSS
   variants and blocks in styles.css read the same mark. */
const media = () => window.matchMedia("(prefers-reduced-motion: reduce)");
const reduced = () =>
	document.documentElement.dataset.motion === "reduce" || media().matches;
const subscribe = (update: () => void) => {
	const query = media();
	query.addEventListener("change", update);
	const mark = new MutationObserver(update);
	mark.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["data-motion"],
	});
	return () => {
		query.removeEventListener("change", update);
		mark.disconnect();
	};
};

export const useReducedMotion = () => useSyncExternalStore(subscribe, reduced);
