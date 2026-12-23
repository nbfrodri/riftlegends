import type { ReactNode } from "react";
import type { Tone } from "./finance-flow";

/** The one colour of each use of the money, in the bars and in the flow. */
export const TONES: Record<Tone, string> = {
	spent: "bg-spent",
	waiting: "bg-series-3",
	free: "bg-good",
	over: "bg-bad",
};

/** A part keeps some px however little it is, so that it can be pointed at. */
export const partStyle = (drawn: number) => ({
	flex: `${drawn} 0 4px`,
});

/** «■ Gastado 1,20 M$»: what a colour means. */
export const Key = ({
	tone,
	label,
	children,
}: {
	tone: Tone;
	label: string;
	children: ReactNode;
}) => (
	<span className="flex items-center gap-1.5 text-muted">
		<i aria-hidden="true" className={`size-2.5 shrink-0 ${TONES[tone]}`} />
		{label} <b className="font-semibold text-text">{children}</b>
	</span>
);
