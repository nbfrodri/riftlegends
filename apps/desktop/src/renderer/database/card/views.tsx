import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useState } from "react";
import type { Chart } from "./chart";
import type { Lit } from "./lit";
import { GuessNote, WheelLine } from "./notes";
import { Side } from "./side";
import { Wheel } from "./wheel";

// The views of one person's card (#2002).

/** What each view needs of the person. */
interface ViewProps {
	chart: Chart;
	name: string;
	/** What the person does, for the hub. */
	hub: ReactNode;
}

/** The first one: the wheel by areas, what surrounds it and `below`. */
export function ProfileView({
	chart,
	name,
	hub,
	worth,
	facts,
	below,
}: ViewProps & {
	/** Outside a career there is none, and what stands out takes its place. */
	worth?: ReactNode;
	facts?: ReactNode;
	below: ReactNode;
}) {
	const [lit, setLit] = useState<Lit | null>(null);
	return (
		<>
			<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_376px] gap-6">
				<div className="flex min-h-0 flex-col gap-1">
					<div className="min-h-0 flex-1">
						<Wheel
							{...chart}
							mode="plain"
							names={[name]}
							hub={hub}
							lit={lit}
							onLight={setLit}
						/>
					</div>
					{/* The lists have the detail in their place. */}
					<WheelLine groups={chart.groups} lit={worth ? lit : null} />
				</div>
				<div className="flex min-h-0 flex-col justify-evenly gap-4">
					{worth ?? (
						<Side
							groups={chart.groups}
							against={chart.against}
							name={name}
							lit={lit}
							onLight={setLit}
							wide
						/>
					)}
					{facts}
				</div>
			</div>
			{below}
		</>
	);
}

/** The wheel with every name, and what stands out or its detail beside it. */
export function WheelView({ chart, name, hub }: ViewProps) {
	const [lit, setLit] = useState<Lit | null>(null);
	const { groups, instead, note } = chart;
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_200px] gap-2">
			<div
				className={cn(
					"-ml-3 flex min-h-0 flex-col gap-1",
					instead && "items-center justify-center",
				)}
			>
				{instead ?? (
					<>
						<div className="min-h-0 flex-1">
							<Wheel
								{...chart}
								mode="named"
								names={[name]}
								hub={chart.hub ?? hub}
								lit={lit}
								onLight={setLit}
							/>
						</div>
						{chart.kind === "attributes" && (
							<p className="pl-3 text-[13px] text-muted leading-tight">
								<GuessNote groups={groups} />
							</p>
						)}
					</>
				)}
			</div>
			<aside className="flex min-h-0 flex-col gap-4">
				{chart.pickers}
				{chart.summary && <p className="sr-only">{chart.summary}</p>}
				{!instead && (
					<Side
						groups={groups}
						against={chart.against}
						name={name}
						lit={lit}
						onLight={setLit}
						empty={note}
						// The names of the stats take two lines under their selects.
						listed={chart.pickers ? 3 : 4}
					/>
				)}
			</aside>
		</div>
	);
}
