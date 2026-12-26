// A labelled value of a career or of one of its copies, as «Cargar» shows them.

export const factLabel = "text-[12px] text-muted uppercase tracking-[0.08em]";

export function Fact({
	name,
	value,
	className = "",
}: {
	name: string;
	value: string;
	className?: string;
}) {
	return (
		<div className={`min-w-0 ${className}`}>
			<dt className={factLabel}>{name}</dt>
			<dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
		</div>
	);
}

/** A game date, a day of the calendar with no time zone. */
export const formatGameDate = (language: string, iso: string) =>
	new Intl.DateTimeFormat(language, {
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	}).format(new Date(iso));

/** A moment of the user's clock, such as when a career was last opened. */
export const formatMoment = (language: string, iso: string) =>
	new Intl.DateTimeFormat(language, {
		day: "numeric",
		month: "short",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	}).format(new Date(iso));
