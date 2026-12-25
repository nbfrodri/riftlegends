import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { FRAME } from "../../assets/framed-photo";
import { PersonPhoto } from "./person-photo";

test.each(["player", "staff"] as const)(
	"without a photo, the drawing of a %s stays inside its slot",
	(kind) => {
		const html = renderToStaticMarkup(
			<PersonPhoto
				person={{ id: "new", handle: "New", team: "one", teamName: "One" }}
				kind={kind}
				className="h-20 w-16"
			/>,
		);
		const slot = html.match(/<span[^>]*data-slot="photo"[^>]*>/)?.[0] ?? "";
		for (const name of [...FRAME.split(" "), "h-20", "w-16"])
			expect(slot).toContain(name);
		expect(html).toContain("<svg");
	},
);
