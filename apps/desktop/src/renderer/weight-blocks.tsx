import { cn } from "@rift-legends/ui-kit/lib/utils";

/** One to three blocks, green or red: how much a reason weighs. */
export const WeightBlocks = ({
	weight,
	up,
	size,
	off = "bg-surface",
}: {
	weight: number;
	up: boolean;
	/** The size of a block. */
	size: string;
	/** The colour of those that do not count. */
	off?: string;
}) => (
	<span aria-hidden="true" className="flex gap-[3px]">
		{[1, 2, 3].map((step) => (
			<span
				key={step}
				className={cn(size, step > weight ? off : up ? "bg-good" : "bg-bad")}
			/>
		))}
	</span>
);
