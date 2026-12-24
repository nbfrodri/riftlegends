import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { type CardGroup, type CardItem, sentences } from "./card-groups";
import { type Found, findLit, type Lit } from "./lit";

// Under the wheel of the cards (#2002): which figures are estimates and,
// where there is no column for it, the detail of what is lit.

/** More known ones than this are counted, not named. */
const NAMED = 5;

interface NoteProps {
	groups: readonly CardGroup[];
	/** Never names them. */
	brief?: boolean;
	/** Comparing, whose the figures are: the estimates of each may differ. */
	names?: readonly [string, string] | undefined;
}

/** One note for the whole wheel instead of an asterisk on every wedge. */
export function GuessNote({ groups, brief = false, names }: NoteProps) {
	const { t, i18n } = useTranslation();
	const items = groups.flatMap((group) => group.items);
	const words = (isGuess: (item: CardItem) => boolean, short: boolean) => {
		const known = items.filter((item) => !isGuess(item));
		const guessed = items.length - known.length;
		if (guessed === 0) return undefined;
		if (known.length === 0) return t("card.estimated.all");
		if (short || known.length > NAMED || guessed < known.length)
			return t("card.estimated.some", { guessed, total: items.length });
		return t("card.estimated.except", {
			list: new Intl.ListFormat(i18n.language).format(
				known.map(({ name }) => name),
			),
		});
	};
	const own = ({ estimated }: CardItem) => estimated !== undefined;
	const theirs = ({ otherEstimated }: CardItem) => otherEstimated !== undefined;
	if (!names || items.every((item) => own(item) === theirs(item))) {
		const note = words(own, brief);
		return note && <>* {note}</>;
	}
	const note = sentences(
		[own, theirs].map((isGuess, index) => {
			const value = words(isGuess, true);
			return (
				value && t("draft.board.averageValue", { name: names[index], value })
			);
		}),
	);
	return note && <>* {note}</>;
}

/**
 * Where there is no column for the detail: a line under the wheel that keeps
 * its room, with what is lit in it and otherwise the note of the estimates.
 */
export function WheelLine({
	groups,
	names,
	lit,
	full = false,
}: Omit<NoteProps, "brief"> & {
	lit: Lit | null;
	/** With what it does too, in two lines. */
	full?: boolean;
}) {
	const found = findLit(groups, lit);
	const { name, detail } = found ? lineOf(found, full) : {};
	return (
		<p
			className={cn(
				"overflow-hidden text-[13px] text-muted leading-[17px]",
				full ? "h-[34px]" : "h-[17px] text-center",
			)}
		>
			{found ? (
				<span
					key={name}
					className="transition-opacity duration-[120ms] ease-out starting:opacity-40 motion-reduce:transition-none"
				>
					<strong className="mr-2 text-text">{name}</strong>
					{detail}
				</span>
			) : (
				<GuessNote groups={groups} brief={!full} names={names} />
			)}
		</p>
	);
}

const lineOf = ({ group, item }: Found, full: boolean) => ({
	name: item?.full ?? group.name,
	detail: full && item ? item.what : (item ?? group).place,
});
