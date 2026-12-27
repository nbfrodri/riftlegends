import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { PersonPhoto } from "../../database/card/person-photo";
import { Level, PostIcon } from "../../database/staff-person";
import { CountryFlag } from "../../draft/country-flag";
import { EstimatedMark } from "../../estimated-mark";
import type { Club } from "./club-asks";

// The people of a club in «Nueva carrera» (#2007): faces, levels and posts.

export type StaffPerson = Club["staff"][number];

/** The photo of someone whose name is next to it. */
export const Face = ({
	person,
	club,
	kind = "player",
	className,
}: {
	person: { id: string; name: string };
	club: Pick<Club, "id" | "name">;
	kind?: "player" | "staff";
	className: string;
}) => (
	<PersonPhoto
		person={{
			id: person.id,
			handle: person.name,
			team: club.id,
			teamName: club.name,
		}}
		kind={kind}
		className={className}
	/>
);

/** A level in a post, marked while it is an estimate. */
function StaffLevel({
	person,
	className,
}: {
	person: StaffPerson;
	className: string;
}) {
	const { t } = useTranslation();
	return (
		<span className={cn("relative", person.estimated && "mr-1.5")}>
			<Level value={person.level} className={className} />
			{person.estimated && (
				<>
					<EstimatedMark />
					<span className="sr-only"> ({t("staff.estimatedText")})</span>
				</>
			)}
		</span>
	);
}

export const headCoachOf = ({ staff }: Club) =>
	staff.find(({ post }) => post.role === "headCoach");

/** The head coach's level, name and flag, mirrored on the left side. */
export function HeadCoach({
	person,
	flip = false,
	className,
}: {
	person: StaffPerson;
	flip?: boolean;
	className?: string;
}) {
	const { t } = useTranslation();
	return (
		<Tooltip
			focusable={person.estimated}
			disabled={!person.estimated}
			content={t("staff.estimatedWhy")}
		>
			<p
				className={cn(
					"flex min-w-0 items-center gap-2 leading-none",
					flip && "flex-row-reverse",
					className,
				)}
			>
				<StaffLevel person={person} className="font-display text-[1.45em]" />
				<b className="truncate leading-tight">{person.name}</b>
				<CountryFlag
					country={person.nationality}
					className="h-3 w-[18px] shrink-0"
				/>
			</p>
		</Tooltip>
	);
}

/** Who else is on the staff, in post order; open posts are not drawn. */
export function OtherStaff({
	club,
	names = false,
}: {
	club: Club;
	/** Their names too, where there is room. */
	names?: boolean;
}) {
	const { t } = useTranslation();
	const others = club.staff.filter(({ post }) => post.role !== "headCoach");
	if (!others.length)
		return names ? (
			<p className="text-[13px] text-muted">
				{t(club.staff.length ? "newCareer.noOtherStaff" : "newCareer.noStaff")}
			</p>
		) : null;
	return (
		<ul
			aria-label={t("career.finances.line.staff")}
			className={cn(
				names ? "grid gap-x-4 gap-y-2" : "flex gap-2",
				names && others.length > 2 && "grid-cols-2",
			)}
		>
			{others.map((person) => {
				const { post } = person;
				const role = t(`staff.role.${post.role}`);
				return (
					<li key={person.id}>
						<Tooltip
							focusable
							heading={person.name}
							content={role}
							extra={person.estimated ? t("staff.estimatedWhy") : undefined}
						>
							<div className="flex items-center gap-1.5 text-[14px] leading-none">
								<PostIcon
									post={post.role}
									position={"position" in post ? post.position : undefined}
								/>
								<StaffLevel person={person} className="text-[15px]" />
								<span className={names ? "whitespace-nowrap" : "sr-only"}>
									{person.name}
								</span>
							</div>
						</Tooltip>
					</li>
				);
			})}
		</ul>
	);
}

/** The most cells of substitutes that fit in the poster. */
const MOST = 4;

/** Small faces of the substitutes; past `MOST`, how many more there are. */
export function Substitutes({ club }: { club: Club }) {
	const { t } = useTranslation();
	const { substitutes } = club;
	if (!substitutes.length)
		return (
			<p className="text-[13px] text-muted">{t("newCareer.noSubstitutes")}</p>
		);
	const shown = substitutes.length > MOST ? MOST - 1 : MOST;
	const rest = substitutes.slice(shown);
	const cell = "block h-11 w-10 overflow-hidden bg-surface";
	return (
		<div className="flex items-center gap-2.5">
			{substitutes.length < 3 && (
				<span aria-hidden="true" className="text-[13px] text-muted">
					{t("newCareer.substitutes")}
				</span>
			)}
			<ul aria-label={t("newCareer.substitutes")} className="flex gap-1">
				{substitutes.slice(0, shown).map((player) => (
					<li key={player.id}>
						<Tooltip
							focusable
							heading={player.handle}
							content={t("newCareer.roleLevel", {
								role: t(`draft.roles.role.${player.role}`),
								level: player.level,
							})}
						>
							<div className={cell}>
								<Face
									person={{ id: player.id, name: player.handle }}
									club={club}
									className="size-full"
								/>
							</div>
						</Tooltip>
					</li>
				))}
				{rest.length > 0 && (
					<li>
						<Tooltip
							focusable
							content={rest.map(({ handle }) => handle).join(", ")}
						>
							<div
								className={cn(
									cell,
									"grid place-items-center font-semibold text-[14px] text-muted",
								)}
							>
								+{rest.length}
							</div>
						</Tooltip>
					</li>
				)}
			</ul>
		</div>
	);
}
