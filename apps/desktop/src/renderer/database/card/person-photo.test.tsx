import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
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
		// The svg is the slot and clips itself. In a box that clipped it, what is
		// written on the crest would count as text cut out of the card.
		expect(html).toMatch(/^<svg data-slot="photo"[^>]*class="[^"]*h-20 w-16"/);
		expect(html).toContain('preserveAspectRatio="xMidYMin slice"');
	},
);
