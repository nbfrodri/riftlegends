import {
	SelectContent,
	SelectItem,
} from "@rift-legends/ui-kit/components/select";

/** The options of a `Select` that are only their text. */
export const PlainOptions = ({
	items,
}: {
	items: readonly { readonly value: string; readonly label: string }[];
}) => (
	<SelectContent>
		{items.map(({ value, label }) => (
			<SelectItem key={value} value={value}>
				{label}
			</SelectItem>
		))}
	</SelectContent>
);
