import type { StaffPost } from "@rift-legends/contracts";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
} from "@rift-legends/ui-kit/components/select";
import { useTranslation } from "react-i18next";
import { Versus } from "../../../market/staff-columns";
import { Level, Photo, PostIcon } from "../../staff-person";
import type { ContractFile, StaffSubject } from "./contract-data";
import { Label } from "./figures";
import { holderOf, keyOf, placesOf, postName } from "./posts";

// The post offered to someone of the staff (plan 29, hiring, U3; #1944): how
// good they would be in it and who loses it.

const Icon = ({ post }: { post: StaffPost }) => (
	<PostIcon
		post={post.role}
		position={post.role === "positionalCoach" ? post.position : undefined}
	/>
);

/** The post, their level in it and who has it in the user's club. */
export function PostLine({
	file,
	post,
}: {
	file: ContractFile;
	post: StaffPost;
}) {
	const { t } = useTranslation();
	const { person, whose, club } = file;
	if (person.kind !== "staff") return null;
	// Without a club to offer one, only what they are.
	const shown = club ? post : (person.held ?? post);
	const isUnplaced = whose === "own" && !person.held;
	return (
		<div className="grid gap-2.5">
			<span className="flex items-center gap-2 text-[15px] leading-tight">
				<Icon post={shown} />
				<b className="min-w-0 flex-1">
					{isUnplaced ? t("staff.unassigned") : postName(shown, t)}
				</b>
				<Match person={person} post={shown} />
			</span>
			{club && whose !== "own" && <Replaces person={person} post={post} />}
		</div>
	);
}

/** Their level in the post and how far it is from who would lose it. */
function Match({ person, post }: { person: StaffSubject; post: StaffPost }) {
	const holder = holderOf(person, post);
	const level = person.levels[post.role];
	return (
		<span className="flex shrink-0 items-baseline gap-1.5">
			<Level value={level} className="font-bold font-display text-[18px]" />
			{holder && holder.id !== person.id && (
				<Versus
					difference={level - holder.levels[post.role]}
					name={holder.name}
				/>
			)}
		</span>
	);
}

function Replaces({ person, post }: { person: StaffSubject; post: StaffPost }) {
	const { t } = useTranslation();
	const holder = holderOf(person, post);
	return (
		<span className="flex h-8 items-center gap-2 text-[14px] text-muted leading-tight">
			{holder ? (
				<Photo person={holder} size="h-8 w-[26px]" />
			) : (
				<span
					aria-hidden="true"
					className="block h-8 w-[26px] shrink-0 border border-muted border-dashed"
				/>
			)}
			{holder
				? t("contract.post.replaces", { name: holder.name })
				: t("contract.post.empty")}
		</span>
	);
}

/** The one of the form, which can be any of the user's club. */
export function PostLane({
	person,
	value,
	disabled,
	onChange,
}: {
	person: StaffSubject;
	value: StaffPost;
	disabled: boolean;
	onChange: (post: StaffPost) => void;
}) {
	const { t } = useTranslation();
	const places = placesOf(person.positions);
	const name = postName(value, t);
	return (
		<div className="grid gap-2.5">
			<span className="flex items-center justify-between gap-2">
				<Label>{t("market.staff.post")}</Label>
				<Match person={person} post={value} />
			</span>
			<Select
				value={keyOf(value)}
				disabled={disabled}
				onValueChange={(key) => {
					const post = places.find((place) => keyOf(place) === key);
					if (post) onChange(post);
				}}
			>
				<SelectTrigger
					aria-label={t("market.staff.post")}
					icon={<Icon post={value} />}
					className="h-9 w-full font-semibold text-[15px]"
				>
					{name}
				</SelectTrigger>
				<SelectContent>
					{places.map((place) => (
						<Place key={keyOf(place)} person={person} place={place} />
					))}
				</SelectContent>
			</Select>
			<Replaces person={person} post={value} />
		</div>
	);
}

/** One of the posts, with who has it and how good each would be. */
function Place({ person, place }: { person: StaffSubject; place: StaffPost }) {
	const { t } = useTranslation();
	const name = postName(place, t);
	const holder = holderOf(person, place);
	return (
		<SelectItem value={keyOf(place)} label={name} icon={<Icon post={place} />}>
			<span className="flex w-[270px] items-center justify-between gap-4">
				<span className="min-w-0">
					<span className="block truncate font-semibold text-[15px]">
						{name}
					</span>{" "}
					<span className="block truncate font-normal text-[13px] text-muted">
						{holder?.name ?? t("staff.vacant")}
					</span>
				</span>{" "}
				<Match person={person} post={place} />
			</span>
		</SelectItem>
	);
}
