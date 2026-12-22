import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";

// The blocks of the career's home and of «Tu trayectoria» (plan 14).

export const box = "bg-panel p-[clamp(12px,1.8vh,18px)]";

/** A section named by its heading. */
export function Panel({
	title,
	className,
	children,
}: {
	title: ReactNode;
	className?: string;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section
			aria-labelledby={id}
			className={cn("flex min-h-0 min-w-0 flex-col gap-1.5", className)}
		>
			<h2
				id={id}
				className="font-semibold text-[13px] text-muted uppercase tracking-[0.055em]"
			>
				{title}
			</h2>
			{children}
		</section>
	);
}
