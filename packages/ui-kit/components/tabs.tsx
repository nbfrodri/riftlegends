import { Tabs as Primitive } from "@base-ui/react/tabs";
import { withState } from "../lib/utils";

// Browser-style tabs on Base UI (plan 32): the list sits on top of its panel
// and the selected tab is filled like the panel, with a full border (#376: no
// line under it, no badge). Arrows, Home and End move between the tabs and
// select them on focus; the last one loops to the first. The panel that
// leaves is hidden at once, so two panels never share the space.

export const Tabs = Primitive.Root;

export function TabsList({
	label,
	className,
	...props
}: Omit<Primitive.List.Props, "aria-label"> & { label: string }) {
	return (
		<Primitive.List
			aria-label={label}
			activateOnFocus
			loopFocus
			data-slot="tabs-list"
			className={withState("relative z-1 -mb-px flex gap-1", className)}
			{...props}
		/>
	);
}

export function Tab({ className, ...props }: Primitive.Tab.Props) {
	return (
		<Primitive.Tab
			data-slot="tab"
			className={withState(
				"press cursor-pointer whitespace-nowrap rounded-t-control border border-transparent bg-transparent px-[clamp(10px,1vw,16px)] py-[7px] text-muted select-none hover:not-data-active:border-line hover:not-data-active:bg-surface hover:not-data-active:text-text focus-visible:outline-2 focus-visible:outline-action focus-visible:-outline-offset-2 data-active:cursor-default data-active:border-line data-active:bg-panel data-active:text-text",
				className,
			)}
			{...props}
		/>
	);
}

export function TabsPanel({ className, ...props }: Primitive.Panel.Props) {
	return (
		<Primitive.Panel
			data-slot="tabs-panel"
			className={withState(
				"border border-line bg-panel data-ending-style:hidden focus-visible:outline-2 focus-visible:outline-action focus-visible:-outline-offset-2",
				className,
			)}
			{...props}
		/>
	);
}
