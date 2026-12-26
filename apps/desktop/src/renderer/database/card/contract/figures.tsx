import type { ReactNode } from "react";

// The type of the figures of a contract.

export const Label = ({ children }: { children: ReactNode }) => (
	<span className="text-[14px] text-muted leading-none">{children}</span>
);

export const Big = ({
	children,
	size,
}: {
	children: ReactNode;
	size: number;
}) => (
	<b
		className="whitespace-nowrap font-bold font-display tabular-nums leading-none tracking-[-0.03em]"
		style={{ fontSize: size }}
	>
		{children}
	</b>
);
