import { useTranslation } from "react-i18next";
import { type CardGroup, type CardItem, sentences } from "./card-groups";
import { useChangeWords } from "./development";

// The wheel of the cards in words (#2002), for the screen reader.

export interface WordsProps {
	groups: readonly CardGroup[];
	/** Names the list that the screen reader has instead. */
	reading: string;
	/** Who the averages are of. */
	against?: string | undefined;
	/** Of the person and, comparing, of the other. */
	names: readonly string[];
}

/** Everything in it, to read without moving along the wheel. */
export function WheelReading(props: WordsProps) {
	const read = useReading(props);
	return (
		<ul aria-label={props.reading} className="sr-only">
			{props.groups.map((group) => (
				<li key={group.key}>{read.group(group)}</li>
			))}
		</ul>
	);
}

export function useReading({ against, names }: WordsProps) {
	const { t } = useTranslation();
	const change = useChangeWords();
	const [own, other] = names;
	const named = (name: string | undefined, value: string | undefined) =>
		name &&
		value !== undefined &&
		t("draft.board.averageValue", { name, value });
	/** Both figures of something, each with whether it is an estimate. */
	const figuresOf = (item: CardItem) =>
		item.series?.map(({ detail }) => detail) ??
		[
			[item.figure, item.estimated],
			...(other ? [[item.otherFigure ?? "—", item.otherEstimated]] : []),
		].map(([figure, guess]) =>
			guess ? `${figure} (${t("staff.estimatedText")})` : `${figure}`,
		);
	return {
		item: (item: CardItem) => {
			if (item.series)
				return sentences([item.full, ...figuresOf(item), item.what]);
			const [mine, theirs] = figuresOf(item);
			const why = item.estimated ?? item.otherEstimated;
			return sentences([
				...(other
					? [item.full, named(own, mine), named(other, theirs)]
					: // Why it is an estimate already says that it is.
						[named(item.full, item.figure)]),
				item.what,
				named(against, item.meanFigure),
				item.place,
				...(item.change && item.value !== null
					? [
							named(
								t("development.last"),
								change.title(item.full, item.value, item.change.up),
							),
							change.causes(item.change),
						]
					: []),
				...item.notes,
				why && named(t("draft.board.estimated"), why),
			]);
		},
		group: ({ name, average, otherAverage, items }: CardGroup) => {
			const [area] = items;
			if (area?.series) return sentences([name, ...figuresOf(area)]);
			const averages = [average, otherAverage].filter((each) => each != null);
			const head = [name, averages.join(" / ")].filter(Boolean).join(" ");
			const list = items.map(
				(item) => `${item.full} ${figuresOf(item).join(" / ")}`,
			);
			return `${head}: ${list.join(", ")}`;
		},
	};
}
