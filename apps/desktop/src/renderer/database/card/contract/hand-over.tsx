import type {
	DirectorLimits,
	MarketNegotiations,
	StaffPost,
} from "@rift-legends/contracts";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SeasonCommand } from "../../../careers/season-command";
import { sameLimits, useDirector } from "../../../market/director";
import {
	DirectorBrief,
	DirectorLine,
	firstLimit,
} from "../../../market/director-brief";
import { Act, Acts } from "./acts";
import { idOf } from "./commands";
import type { ContractFile } from "./contract-data";
import { PostLine } from "./post-lane";
import { Scene } from "./scene";

// Handing an operation to the sporting director (plan 30, D3 and U4; #1621):
// beside the user's own offer, with what they can agree in it.

type Offer = MarketNegotiations[number];

/** Why the director cannot take this one, if so. */
function useWhyNot({ person }: ContractFile, last: Offer | undefined) {
	const { t } = useTranslation();
	const { view, director } = useDirector();
	if (!view) return "";
	if (!director)
		return t(view.away ? "contract.director.away" : "contract.director.none");
	if (director.person === person.id) return t("contract.director.own");
	return last && !last.director ? t("contract.director.yours") : null;
}

/** The button that opens it, or why it does not. */
export function DirectorAct({
	file,
	last,
	off,
	onClick,
}: {
	file: ContractFile;
	/** The offer they would go on from. */
	last: Offer | undefined;
	off: boolean;
	onClick: () => void;
}) {
	const { t } = useTranslation();
	const why = useWhyNot(file, last);
	return (
		<Act off={off || why !== null} note={why} onClick={onClick}>
			{t(last?.director ? "contract.director.goOn" : "contract.director.act")}
		</Act>
	);
}

const commandOf = (
	{ person, whose }: ContractFile,
	post: StaffPost | undefined,
	instructions: DirectorLimits | null,
): SeasonCommand => ({
	kind: "market.delegate",
	payload: {
		...idOf(person),
		...(person.kind === "staff" && whose !== "own" && post && { post }),
		...(instructions && { instructions }),
	},
});

export function HandOver({
	file,
	post,
	last,
	titleId,
	off,
	onBack,
	onChange,
	onSend,
}: {
	file: ContractFile;
	/** The one offered to someone of the staff. */
	post: StaffPost | undefined;
	/** The offer they would go on from. */
	last: Offer | undefined;
	titleId: string;
	off: boolean;
	onBack: () => void;
	onChange: () => void;
	/** The operation, with the limits shown if they are not the general ones. */
	onSend: (command: SeasonCommand, director: string) => void;
}) {
	const { t } = useTranslation();
	const { view, director, most } = useDirector();
	const [draft, setDraft] = useState<DirectorLimits | null>(null);
	const brief = useRef<HTMLDivElement>(null);
	useEffect(
		() => firstLimit(brief.current)?.focus({ preventScroll: true }),
		[],
	);
	const own = last?.director?.own && last.director.limits;
	const general = view?.limits ?? {};
	const limits = draft ?? own ?? general;
	return (
		<form
			// A figure written between two stops of its bar is as good as any.
			noValidate
			onSubmit={(event) => {
				event.preventDefault();
				if (off || !view || !director) return;
				// Without any, the talks would keep their own.
				const isGeneral = !own && sameLimits(general, limits);
				const instructions = isGeneral ? null : limits;
				onSend(commandOf(file, post, instructions), director.name);
			}}
			className="flex min-h-0 flex-1 flex-col gap-4"
		>
			<Scene
				file={file}
				reasons={file.club?.outlook.reasons ?? []}
				titleId={titleId}
				keeps
			>
				<div ref={brief} className="grid gap-[18px]">
					{director && (
						<DirectorLine director={director} free={file.whose === "free"} />
					)}
					{post && file.whose !== "own" && <PostLine file={file} post={post} />}
					<hr className="border-line" />
					<p className="font-semibold text-[14px] leading-tight">
						{t("contract.director.one")}
					</p>
					<DirectorBrief
						value={limits}
						most={most}
						hasFee={file.whose === "other"}
						disabled={off}
						onChange={(next) => {
							setDraft(next);
							onChange();
						}}
					/>
				</div>
			</Scene>
			<Acts>
				<Act off={off} onClick={onBack}>
					{t("contract.answer.back")}
				</Act>
				<Act main off={off || !director}>
					{t("contract.director.start")}
				</Act>
			</Acts>
		</form>
	);
}
