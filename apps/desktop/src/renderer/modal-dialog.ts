import { type RefObject, useEffect } from "react";

type Focusable = RefObject<HTMLElement | null>;

/**
 * Opens `dialog` as a native modal while mounted, over any other, with the
 * focus in `first`. Closed, the focus goes back to what had it or, if that is
 * gone from the page, to `fallback`. Both refs must be stable.
 */
export function useModalDialog(
	dialog: RefObject<HTMLDialogElement | null>,
	{ first, fallback }: { first?: Focusable; fallback?: Focusable } = {},
) {
	useEffect(() => {
		const current = dialog.current;
		const previous = document.activeElement;
		current?.showModal();
		first?.current?.focus({ preventScroll: true });
		return () => {
			current?.close();
			const back =
				previous instanceof HTMLElement &&
				previous.isConnected &&
				previous !== document.body
					? previous
					: fallback?.current;
			back?.focus({ preventScroll: true });
		};
	}, [dialog, first, fallback]);
}
