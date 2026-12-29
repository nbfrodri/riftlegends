import type { MarketNegotiations, StaffPost } from "@rift-legends/contracts";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SeasonCommand } from "../../../careers/season-command";
import { instructCommand, useDirector } from "../../../market/director";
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
// beside the user's own offer, with what they can agree in any of them.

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
): SeasonCommand => ({
	kind: "market.delegate",
	payload: {
		...idOf(person),
		...(person.kind === "staff" && whose !== "own" && post && { post }),
	},
});

export function HandOver({
	file,
	post,
	titleId,
	off,
	onBack,
	onChange,
	onSend,
}: {
	file: ContractFile;
	/** The one offered to someone of the staff. */
	post: StaffPost | undefined;
	titleId: string;
	off: boolean;
	onBack: () => void;
	onChange: () => void;
	/** The new instructions, if any, and the operation. */
	onSend: (commands: readonly SeasonCommand[], director: string) => void;
}) {
	const { t } = useTranslation();
	const { view, director, most } = useDirector();
	const [draft, setDraft] = useState(view?.limits);
	const brief = useRef<HTMLDivElement>(null);
	useEffect(
		() => firstLimit(brief.current)?.focus({ preventScroll: true }),
		[],
	);
	const limits = draft ?? view?.limits ?? {};
	return (
		<form
			// A figure written between two stops of its bar is as good as any.
			noValidate
			onSubmit={(event) => {
				event.preventDefault();
				if (off || !view || !director) return;
				onSend(
					[...instructCommand(view, limits), commandOf(file, post)],
					director.name,
				);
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
				<Act main off={off || !director} note={t("contract.director.all")}>
					{t("contract.director.start")}
				</Act>
			</Acts>
		</form>
	);
}
