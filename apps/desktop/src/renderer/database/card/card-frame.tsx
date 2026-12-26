import { X } from "lucide-react";
import {
	type ReactNode,
	type Ref,
	type RefObject,
	useEffect,
	useRef,
	useSyncExternalStore,
} from "react";

// The window of the cards (#2002): a modal that takes most of the app. It is
// drawn for 1152x634 and grows with the window, so it never scrolls.

const DRAWN = { width: 1152, height: 634 };

/** The same limits as the dialog's own size. */
const scaleOf = () =>
	Math.max(
		1,
		Math.min(
			Math.min(window.innerWidth * 0.9, 1360) / DRAWN.width,
			Math.min(window.innerHeight * 0.88, 860) / DRAWN.height,
		),
	);

const onResize = (listener: () => void) => {
	window.addEventListener("resize", listener);
	return () => window.removeEventListener("resize", listener);
};

/** Escape, the cross or a press outside closes it; the trigger gets the focus. */
export function CardFrame({
	label,
	closeLabel,
	trigger,
	fallback,
	onClose,
	children,
}: {
	label: string;
	closeLabel: string;
	trigger: HTMLElement | null;
	/** Gets the focus if the trigger is gone from the page; a stable ref. */
	fallback?: RefObject<HTMLElement | null> | undefined;
	onClose: () => void;
	/** Places the cross, which moves when two people are compared. */
	children: (close: ReactNode) => ReactNode;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	// Only a press that starts and ends on the backdrop closes (not a drag out).
	const pressedBackdrop = useRef(false);
	const close = useRef<HTMLButtonElement>(null);
	const scale = useSyncExternalStore(onResize, scaleOf);

	useEffect(() => {
		const current = dialog.current;
		current?.showModal();
		// Escape reaches the dialog from inside it.
		close.current?.focus({ preventScroll: true });
		return () => {
			current?.close();
			const back = trigger?.isConnected ? trigger : fallback?.current;
			back?.focus({ preventScroll: true });
		};
	}, [trigger, fallback]);
	return (
		<dialog
			ref={dialog}
			aria-label={label}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onPointerDown={(event) => {
				pressedBackdrop.current = event.target === event.currentTarget;
			}}
			onClick={(event) => {
				if (pressedBackdrop.current && event.target === event.currentTarget)
					onClose();
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					onClose();
				}
			}}
			className="m-auto h-[min(88dvh,860px)] max-h-none w-[min(90vw,1360px)] max-w-none overflow-hidden border border-line bg-panel p-0 text-text backdrop:bg-black/65"
		>
			<div className="flex h-full" style={{ zoom: scale }}>
				{children(<Close ref={close} label={closeLabel} onClose={onClose} />)}
			</div>
		</dialog>
	);
}

const Close = ({
	ref,
	label,
	onClose,
}: {
	ref: Ref<HTMLButtonElement>;
	label: string;
	onClose: () => void;
}) => (
	<button
		ref={ref}
		type="button"
		aria-label={label}
		onClick={onClose}
		className="press grid size-9 shrink-0 cursor-pointer place-items-center rounded-control text-muted hover:bg-panel hover:text-action"
	>
		<X size={20} aria-hidden />
	</button>
);
