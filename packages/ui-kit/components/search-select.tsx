import { Combobox } from "@base-ui/react/combobox";
import { CSPProvider } from "@base-ui/react/csp-provider";
import { Check, ChevronDown, Search } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { UNDER_ANCHOR } from "../lib/popup-position";
import { withState } from "../lib/utils";

export interface SearchSelectItem {
	value: string;
	/** What the trigger shows and the search matches. */
	label: string;
	/** Secondary text after the label, in the list only. */
	detail?: ReactNode;
	/** Decorative icon (a logo) before the label, in the list and the trigger. */
	icon?: ReactNode;
	/** Decorative photo of a person before the label, in the list only. */
	photo?: ReactNode;
}

export interface SearchSelectGroup {
	/** Heading of the group; a group without one shows no heading. */
	label?: string;
	/** Decorative content to the left of the heading. */
	icon?: ReactNode;
	items: SearchSelectItem[];
}

/**
 * A select for long lists: its popup has a search box on top and the items
 * under group headings (Caja style, like `Select`).
 */
export function SearchSelect(props: {
	/** Accessible name of the trigger. */
	label: string;
	/** Accessible name and placeholder of the search box. */
	searchLabel: string;
	/** Shown when the search matches nothing. */
	empty: string;
	groups: readonly SearchSelectGroup[];
	/** Shown instead of `groups` while the search box is empty (#858). */
	suggestions?: readonly SearchSelectGroup[] | undefined;
	value: string;
	onChange: (value: string) => void;
	className?: string;
	/** Id of the text that describes the trigger, such as an error next to it. */
	describedBy?: string | undefined;
	/** The value is not accepted: the trigger gets a full red border and `aria-invalid`. */
	invalid?: boolean | undefined;
}) {
	// Inside a modal <dialog> (the top layer), the list must live in it, or it
	// opens behind (#858).
	const [dialog, setDialog] = useState<HTMLElement | null>(null);
	const findDialog = useCallback(
		(element: HTMLElement | null) =>
			setDialog(element?.closest<HTMLElement>("dialog") ?? null),
		[],
	);
	const [query, setQuery] = useState("");
	const shown =
		props.suggestions && query.trim() === "" ? props.suggestions : props.groups;
	const selected =
		[...props.groups, ...(props.suggestions ?? [])]
			.flatMap((group) => group.items)
			.find((item) => item.value === props.value) ?? null;
	// Logos keep their colours on a framed selection, never on a filled one
	// (#1008, #1583): the whole list is framed when any item has an icon.
	const framed = [...props.groups, ...(props.suggestions ?? [])].some((group) =>
		group.items.some((item) => item.icon),
	);
	return (
		<Combobox.Root
			items={shown}
			onInputValueChange={setQuery}
			value={selected}
			onValueChange={(item: SearchSelectItem | null) =>
				item && props.onChange(item.value)
			}
			isItemEqualToValue={(a: SearchSelectItem, b: SearchSelectItem) =>
				a.value === b.value
			}
		>
			<Combobox.Trigger
				ref={findDialog}
				aria-label={props.label}
				aria-describedby={props.describedBy}
				aria-invalid={props.invalid || undefined}
				className={withState(
					"press inline-flex min-w-0 cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-control border border-line bg-surface px-2 py-[5px] text-text select-none hover:not-data-disabled:border-muted data-popup-open:border-action data-disabled:cursor-default data-disabled:text-muted aria-invalid:border-bad hover:not-data-disabled:aria-invalid:border-bad",
					props.className,
				)}
			>
				<span className="flex min-w-0 items-center gap-2">
					{selected?.icon && <ItemIcon icon={selected.icon} />}
					<span className="truncate">
						<Combobox.Value />
					</span>
				</span>
				<ChevronDown
					aria-hidden="true"
					className="size-4 shrink-0 text-muted"
				/>
			</Combobox.Trigger>
			{/* The renderer CSP (style-src 'self') blocks the <style> Base UI would inject. */}
			<CSPProvider disableStyleElements>
				<Combobox.Portal container={dialog ?? undefined}>
					{/* Below the dialog layer (z-50), so a dialog opened over this card covers the list (#988). */}
					<Combobox.Positioner {...UNDER_ANCHOR} className="z-40">
						<Combobox.Popup
							aria-label={props.label}
							className="flex max-h-[min(26rem,var(--available-height))] w-[max(var(--anchor-width),18rem)] flex-col rounded-control border border-line bg-panel text-text transition-opacity duration-100 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
						>
							<div className="flex items-center gap-2 border-line border-b px-2">
								<Search
									aria-hidden="true"
									className="size-4 shrink-0 text-muted"
								/>
								<Combobox.Input
									aria-label={props.searchLabel}
									placeholder={props.searchLabel}
									className="h-8 w-full min-w-0 bg-transparent text-text outline-none placeholder:text-muted"
								/>
							</div>
							<Combobox.Empty className="px-2 py-3 text-muted empty:hidden">
								{props.empty}
							</Combobox.Empty>
							<Combobox.List className="min-h-0 overflow-y-auto overscroll-contain py-1 empty:p-0">
								{(group: SearchSelectGroup) => (
									<Combobox.Group
										key={group.label ?? ""}
										items={group.items}
										className="pb-1 last:pb-0"
									>
										{group.label && (
											<Combobox.GroupLabel className="flex items-center gap-2 px-2 pt-2 pb-1 font-semibold text-[12px] text-muted uppercase tracking-[0.055em] select-none">
												{group.icon && (
													<span aria-hidden="true">{group.icon}</span>
												)}
												{group.label}
											</Combobox.GroupLabel>
										)}
										<Combobox.Collection>
											{(item: SearchSelectItem) => (
												<Combobox.Item
													key={item.value}
													value={item}
													className={
														framed
															? // Framed on a dark fill: a colour logo keeps its colours (#1008, #1583). Hover and focus
																// ring in the text colour, so they never read as the action-coloured selection (#1494).
																"flex cursor-pointer items-center justify-between gap-3 border border-transparent px-2 py-1 outline-none select-none data-highlighted:bg-surface data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-solid data-highlighted:outline-text data-selected:border-action data-selected:bg-canvas data-selected:font-semibold data-selected:text-action"
															: // The chosen item is filled; its detail (such as a coloured rating) turns dark with it, for AA contrast (#987).
																"flex cursor-pointer items-center justify-between gap-3 px-2 py-[5px] outline-none select-none data-highlighted:not-data-selected:bg-surface data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-solid data-highlighted:outline-action data-selected:bg-action data-selected:font-semibold data-selected:text-on-action data-selected:**:text-on-action data-selected:data-highlighted:outline-on-action"
													}
												>
													<span className="flex min-w-0 items-center gap-2">
														{item.icon && <ItemIcon icon={item.icon} />}
														{item.photo && (
															<span aria-hidden="true" className="shrink-0">
																{item.photo}
															</span>
														)}
														<span className="truncate">{item.label}</span>
													</span>
													<span className="flex shrink-0 items-center gap-2 text-[13px] text-muted">
														{item.detail}
														<Combobox.ItemIndicator className="flex">
															<Check
																aria-hidden="true"
																className="size-4 shrink-0"
															/>
														</Combobox.ItemIndicator>
													</span>
												</Combobox.Item>
											)}
										</Combobox.Collection>
									</Combobox.Group>
								)}
							</Combobox.List>
						</Combobox.Popup>
					</Combobox.Positioner>
				</Combobox.Portal>
			</CSPProvider>
		</Combobox.Root>
	);
}

/** A decorative icon before an item's label, hidden from screen readers. */
function ItemIcon({ icon }: { icon: ReactNode }) {
	return (
		<span aria-hidden="true" className="flex size-4 shrink-0 items-center">
			{icon}
		</span>
	);
}
