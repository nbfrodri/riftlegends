import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { type ReactNode, useState } from "react";
import { useTeamLogoSrc } from "../assets";

// Crests of the packaged fictional teams (from the approved mockups). Any other
// team shows its initial until plan 10 brings real content.
const crests: Record<string, string> = {
	forge: "M8 12h52L49 23H20zm12 16h27L36 39H23zm4 16h9l-4 13z",
	shoal:
		"M5 23 28 9l30 9-9 7-20-6-15 9zm3 13 21-12 24 7-9 7-14-5-13 8zm6 12 17-9 11 4-13 12z",
};

const box = "h-[100px] w-[135px]";

/**
 * A team's downloaded logo when it has one, else its own crest. Both fill the
 * same fixed box, so a late or failed logo never moves the layout.
 */
export function TeamCrest({
	id,
	name,
	className = box,
	letters = name.slice(0, 1).toUpperCase(),
}: {
	id: string;
	name: string;
	className?: string;
	/** What the own crest of a team without a drawing says, up to 3 letters. */
	letters?: string;
}) {
	const logo = useTeamLogoSrc(id);
	const [failed, setFailed] = useState<string>();
	const path = crests[id];
	const fontSize = [44, 34, 24][letters.length - 1] ?? 24;
	if (logo && failed !== logo) {
		return (
			<img
				src={logo}
				alt=""
				className={`${className} object-contain`}
				onError={() => setFailed(logo)}
			/>
		);
	}
	return (
		<svg viewBox="0 0 64 64" aria-hidden="true" className={className}>
			{path ? (
				<path fill="currentColor" d={path} />
			) : (
				<text
					x="32"
					y={fontSize === 44 ? 46 : 32 + fontSize / 3}
					textAnchor="middle"
					fontSize={fontSize}
					fontWeight="700"
					fill="currentColor"
				>
					{letters}
				</text>
			)}
		</svg>
	);
}

/**
 * A team shown as its logo alone (#1264): the name is the accessible name and
 * the Caja tooltip, so it is never read twice as text.
 */
export function NamedCrest({
	id,
	name,
	className,
}: {
	id: string;
	name: string;
	className: string;
}) {
	return (
		<OnlyNamed name={name}>
			<TeamCrest id={id} name={name} className={className} />
		</OnlyNamed>
	);
}

/** A drawing that `name` is not written next to. */
export const OnlyNamed = ({
	name,
	children,
}: {
	name: string;
	children: ReactNode;
}) => (
	<Tooltip content={name}>
		<span
			role="img"
			aria-label={name}
			className="inline-flex shrink-0 items-center align-middle"
		>
			{children}
		</span>
	</Tooltip>
);

/** `Griffin (Korean Team)` and `Team Flash.Vietnam`: not part of the name. */
const disambiguation = / \(.*\)$|\.[A-Za-z]+$/;

const initialsOf = (team: string) =>
	team
		.replace(disambiguation, "")
		.split(/[\s-]+/)
		.slice(0, 3)
		.map((word) => word.slice(0, 1).toUpperCase())
		.join("");

/**
 * The crest of a club of any year (#2109): `team` is its name of that time, as
 * the honours give it, or its id in the years of the career. Without a logo it
 * shows its initials.
 */
export function PastCrest({
	team,
	className,
}: {
	team: string;
	className: string;
}) {
	return (
		<TeamCrest
			id={team}
			name={team}
			letters={initialsOf(team)}
			className={className}
		/>
	);
}

/** `Griffin (Korean Team)` and `Team Flash.Vietnam`: not part of the name. */
const disambiguation = / \(.*\)$|\.[A-Za-z]+$/;

const initialsOf = (team: string) =>
	team
		.replace(disambiguation, "")
		.split(/[\s-]+/)
		.slice(0, 3)
		.map((word) => word.slice(0, 1).toUpperCase())
		.join("");

/**
 * The crest of a club of any year (#2109): `team` is its name of that time, as
 * the honours give it, or its id in the years of the career. Without a logo it
 * shows its initials.
 */
export function PastCrest({
	team,
	className,
}: {
	team: string;
	className: string;
}) {
	return (
		<TeamCrest
			id={team}
			name={team}
			letters={initialsOf(team)}
			className={className}
		/>
	);
}
