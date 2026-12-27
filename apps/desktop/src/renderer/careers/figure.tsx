import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { CSSProperties, ReactNode } from "react";
import { type MoneyLine, MoneyLines } from "./money-lines";

/** What stands behind a figure that reads short on screen. */
export interface FigureDetail {
	readonly label: string;
	readonly value: string;
	/** The value as it is read out, when it is not as it is written. */
	readonly said?: string;
	readonly lines?: readonly MoneyLine[];
	/** A rule that explains it, as a whole sentence. */
	readonly note?: string | undefined;
}

/** «Fichajes: 900 $. Ventas: 400 $. The rule.» */
const spoken = ({ label, value, said, lines = [], note }: FigureDetail) =>
	[
		`${label}: ${said ?? value}`,
		...lines.map((line) => `${line.label}: ${line.amount}`),
		...(note ? [note] : []),
	].join(". ");

/**
 * A figure whose tooltip has its whole amount, its breakdown and its rule, on
 * hover and from the keyboard; its name reads the same out.
 */
export function Figure({
	detail,
	className,
	style,
	children,
}: {
	detail: FigureDetail;
	className?: string | undefined;
	style?: CSSProperties | undefined;
	children?: ReactNode;
}) {
	const { label, value, lines = [], note } = detail;
	return (
		<Tooltip
			heading={label}
			content={value}
			extra={
				lines.length > 0 || note ? (
					<>
						<MoneyLines lines={lines} />
						{note && <span className="mt-1 block text-muted">{note}</span>}
					</>
				) : undefined
			}
		>
			<div
				role="img"
				aria-label={spoken(detail)}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
				tabIndex={0}
				className={className}
				style={style}
			>
				{children}
			</div>
		</Tooltip>
	);
}
