import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { MessageCircle } from "lucide-react";
import {
	type ComponentProps,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../../../shared/bridge";
import {
	type SeasonCommand,
	useSeasonCommand,
} from "../../../careers/season-command";
import type { SeasonHandle } from "../../../competition/season";
import { CoreErrorMessage } from "../../../core";
import { TeamCrest } from "../../../draft/team-crest";
import { useMoney } from "../../../money";
import { offerCommand, offerOf } from "./commands";
import type { Club, ContractFile } from "./contract-data";
import { delegatedText, withdrawnText } from "./director-text";
import { HandOver } from "./hand-over";
import { OfferForm } from "./offer-form";
import type { OptionsProps } from "./options";
import { OwnOffer } from "./own-offer";
import { PlayerRequest } from "./player-request";
import { ReceivedOffer } from "./received-offer";
import { useStateWords } from "./state-words";
import type { FormStart, TalkProps } from "./talk-props";
import { offeredText } from "./talk-text";
import { type AnyTalk, fileOf, type OwnOffer as Own } from "./talks";

// What waits for the user with someone, one at a time, and what came of the
// last answer (#1620).

export function ContractTalks({
	file,
	talks,
	season,
	first,
	children,
}: {
	file: ContractFile;
	talks: readonly AnyTalk[];
	season: SeasonHandle;
	first: string | undefined;
	/** With nothing under way; its title names the view. */
	children: (
		props: Pick<OptionsProps, "off" | "offer" | "answer"> & { titleId: string },
	) => ReactNode;
}) {
	const { t } = useTranslation();
	const titleId = useId();
	const [chosen, setChosen] = useState(first);
	const [told, setTold] = useState("");
	const [answered, setAnswered] = useState<string>();
	const [form, setForm] = useState<FormStart | null>(null);
	const section = useRef<HTMLElement>(null);
	/** What opened the form, by its name: it comes back as another button. */
	const opener = useRef<string | null>(null);
	const status = useRef<HTMLParagraphElement>(null);
	const { send, sending, error, clear } = useSeasonCommand(season);
	const talk = talks.find(({ id }) => id === chosen) ?? talks[0];
	const { club } = file;
	const answer = async (
		commands: SeasonCommand | readonly SeasonCommand[],
		say: (facts: readonly CoreFact[]) => string,
	) => {
		const facts: CoreFact[] = [];
		for (const command of [commands].flat()) {
			const told = await send(command);
			if (!told) {
				// What was refused is the operation: the instructions did change.
				setTold(withdrawnText(facts, t) ?? "");
				return;
			}
			facts.push(...told);
		}
		setAnswered(talk?.step);
		setTold(say(facts));
		setForm(null);
		// Its button goes with what it answered.
		status.current?.focus({ preventScroll: true });
	};
	const offer = (start: FormStart) => {
		// From the form, what opened the form.
		if (!form) opener.current = document.activeElement?.textContent ?? null;
		setTold("");
		clear();
		setForm(start);
	};
	useEffect(() => {
		if (form || opener.current === null) return;
		const name = opener.current;
		opener.current = null;
		[...(section.current?.querySelectorAll("button") ?? [])]
			.find(({ textContent }) => textContent === name)
			?.focus({ preventScroll: true });
	}, [form]);
	const own = talks.find((other): other is Own => other.kind === "own");
	return (
		<section
			ref={section}
			aria-labelledby={titleId}
			className="flex min-h-0 flex-1 flex-col gap-4"
		>
			<p
				ref={status}
				role="status"
				tabIndex={-1}
				className={
					told
						? "bg-surface px-3 py-2 font-semibold text-[15px] leading-tight outline-none"
						: "sr-only"
				}
			>
				{told}
			</p>
			{error && <CoreErrorMessage error={error} />}
			{!form && talk && talks.length > 1 && (
				<Choice
					file={file}
					talks={talks}
					value={talk.id}
					onChange={(id) => {
						setChosen(id);
						setTold("");
						clear();
					}}
				/>
			)}
			{form && typeof form === "object" ? (
				<HandOverOf
					file={file}
					post={form.post}
					titleId={titleId}
					off={sending}
					onChange={clear}
					onBack={() => {
						clear();
						setForm(null);
					}}
					answer={(...given) => {
						opener.current = null;
						void answer(...given);
					}}
				/>
			) : form && club ? (
				<FormOf
					file={file}
					club={club}
					titleId={titleId}
					clause={form === "clause"}
					last={own}
					off={sending}
					onChange={clear}
					onDelegate={(post) => offer({ post })}
					onBack={() => setForm(null)}
					answer={(...given) => {
						opener.current = null;
						void answer(...given);
					}}
				/>
			) : talk && club ? (
				<Talk
					key={talk.step}
					talk={talk}
					own={file}
					club={club}
					titleId={titleId}
					session={season.sessionId}
					off={sending || answered === talk.step}
					offer={offer}
					answer={(...given) => void answer(...given)}
				/>
			) : (
				children({
					titleId,
					off: sending,
					offer,
					answer: (...given) => void answer(...given),
				})
			)}
		</section>
	);
}

type FormOfProps = Omit<
	ComponentProps<typeof OfferForm>,
	"onSend" | "stateWords"
> &
	Pick<OptionsProps, "answer">;

function FormOf({ answer, ...form }: FormOfProps) {
	const { file, club } = form;
	const { t } = useTranslation();
	const money = useMoney();
	const { person, teamName } = file;
	return (
		<OfferForm
			{...form}
			stateWords={useStateWords(file, club)}
			onSend={(terms) =>
				answer(offerCommand(offerOf(file, terms)), (facts) =>
					offeredText(facts, {
						t,
						...money,
						handle: person.handle,
						club: person.team ? teamName(person.team) : "",
					}),
				)
			}
		/>
	);
}

type HandOverOfProps = Omit<ComponentProps<typeof HandOver>, "onSend"> & {
	readonly answer: (
		commands: readonly SeasonCommand[],
		say: (facts: readonly CoreFact[]) => string,
	) => void;
};

function HandOverOf({ answer, ...props }: HandOverOfProps) {
	const { t } = useTranslation();
	const money = useMoney();
	const { person, teamName } = props.file;
	return (
		<HandOver
			{...props}
			onSend={(commands, director) =>
				answer(commands, (facts) =>
					delegatedText(facts, director, {
						t,
						...money,
						handle: person.handle,
						club: person.team ? teamName(person.team) : "",
					}),
				)
			}
		/>
	);
}

/** Which of them, by the crest of who offers. */
function Choice({
	file: { club, teamName },
	talks,
	value,
	onChange,
}: {
	file: ContractFile;
	talks: readonly AnyTalk[];
	value: string;
	onChange: (id: string) => void;
}) {
	const { t } = useTranslation();
	const labelOf = (talk: AnyTalk) => {
		if (talk.kind === "received") return teamName(talk.offer.from);
		return t(
			talk.kind === "own"
				? "contract.answer.yourOffer"
				: "contract.answer.hisRequest",
		);
	};
	const crestOf = (talk: AnyTalk) =>
		talk.kind === "received" ? talk.offer.from : (club?.id ?? "");
	return (
		<SegmentedControl
			label={t("contract.answer.label")}
			value={value}
			onChange={onChange}
			className="self-start text-[14px]"
			options={talks.map((talk) => ({
				value: talk.id,
				label: labelOf(talk),
				icon:
					talk.kind === "request" ? (
						<MessageCircle size={18} />
					) : (
						<TeamCrest
							id={crestOf(talk)}
							name={labelOf(talk)}
							className="size-5"
						/>
					),
			}))}
		/>
	);
}

type Given = Omit<TalkProps<AnyTalk>, "file" | "words" | "stateWords">;

function Talk({ talk, club, ...given }: Given & { club: Club }) {
	const { own } = given;
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const stateWords = useStateWords(own, club);
	const other =
		talk.kind === "received"
			? talk.offer.from
			: talk.kind === "own"
				? talk.offer.to
				: null;
	const props = {
		...given,
		file: fileOf(own, talk),
		stateWords,
		words: {
			t,
			money,
			short,
			handle: own.person.handle,
			club: other ? own.teamName(other) : "",
		},
	};
	switch (talk.kind) {
		case "received":
			return <ReceivedOffer {...props} talk={talk} />;
		case "own":
			return <OwnOffer {...props} talk={talk} />;
		case "request":
			return <PlayerRequest {...props} talk={talk} />;
	}
}
