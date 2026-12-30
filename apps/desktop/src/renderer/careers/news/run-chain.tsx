import { cn } from "@rift-legends/ui-kit/lib/utils";
import { CellCrest } from "./cover-parts";
import type { FigureOf } from "./cover-people";

/** The series of a streak, the last one at the right: each rival and score. */
export const RunChain = ({
	series,
	className,
}: Pick<FigureOf<"run">, "series"> & { className?: string }) => (
	<span className={cn("flex gap-[calc(3*var(--u))]", className)}>
		{series.map(({ rival, score: [own, theirs] }, at) => (
			<span
				// biome-ignore lint/suspicious/noArrayIndexKey: the same rival may be there twice, and they never move.
				key={at}
				className="grid min-w-0 justify-items-center gap-[calc(7*var(--u))] bg-canvas py-[calc(9*var(--u))]"
			>
				<CellCrest
					club={rival}
					className="h-[calc(32*var(--u))] w-[calc(40*var(--u))]"
				/>
				<b
					className={cn(
						"leading-none [font-size:calc(14*var(--u))]",
						own > theirs ? "text-good" : "text-bad",
					)}
				>
					{own}–{theirs}
				</b>
			</span>
		))}
	</span>
);
