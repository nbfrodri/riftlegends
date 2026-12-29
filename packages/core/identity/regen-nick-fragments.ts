// The nicks of the regens (plan 16, N1): a short word or two pieces together,
// 3 to 12 characters. No two are the same, nor one of an AI manager's. None is
// a real nick of the content when written; one that becomes real is never
// drawn (N2).

const words = (list: string) => list.trim().split(/\s+/);

/**
 * Common and invented words, dealt to the regions in turns: append them at the
 * end, in sixes, so every word stays with its region.
 */
export const REGEN_WORDS = words(`
	Adobe Agave Alder Almond Amble Anise Antler Anvil Arbor Ashlar Aspen Atoll
	Auburn Awning Badger Bagel Balsa Bamboo Banjo Barley Basalt Basil Baxo
	Beacon Beetle Bento Birch Biscuit Bison Bonsai Borel Bramble Brevo Brine
	Briolo Brisk Bronze Bubble Buffer Bugle Burrow Cabin Cactus Calder Camber
	Canoe Canopy Canvas Caper Caramel Carbon Cargo Cashew Cedar Cello Ceniza
	Chalk Cherry Chive Chuva Cirrus Citron Clamp Clay Cobalt Compass Condor
	Coral Corbel Cosmo Cotton Cougar Crayon Cricket Custard Cypress Dabble Dalvo
	Dapple Delko Denim Derby Dimo Dingo Domino Donut Doodle Dorado Drizzle Drovo
	Dulse Dusty Duvet Easel Elgin Ember Emu Enamel Epoch Ermine Etch Fable
	Falcon Farol Fathom Fidget Fig Finch Fjord Flannel Flask Flint Fluke Foam
	Fondue Forro Foxtrot Freckle Fresco Funnel Fusilo Gable Gadget Garnet Gazebo
	Gelato Ginger Ginkgo Glacier Goblet Golem Gondola Gopher Granite Gravel
	Grotto Guava Gusto Hallow Hammock Harbor Heron Hickory Hinge Hobble Hollow
	Honey Hornet Hoshu Huddle Ibex Icicle Igloo Indigo Inkwell Ivoz Jalo Jingle
	Jovin Jumbo Juniper Jute Kapok Kayak Kelp Kelvo Kernel Kestrel Kettle Kindle
	Kiosk Kolto Kombu Kopel Korv Krait Kumquat Ladle Lagoon Lantern Larch Lasso
	Latte Lemon Lentil Lichen Lindo Linen Lobby Lodge Lotus Lupin Macaw Magnet
	Mallet Mambo Mantis Marmot Marrow Meadow Melon Mellow Merlo Millet Mimosa
	Minnow Mistral Mitten Molten Monsoon Moose Mosaic Muffin Mural Mustard Nacho
	Navel Nebel Nectar Nettle Nickel Nimbus Nivo Noddle Noodle Nougat Nubo
	Nutmeg Oasis Oboe Ocelot Octave Oilo Olive Onda Opal Orbit Orchid Oregano
	Oriole Osprey Ovelo Oxide Oyster Paddle Pampa Panda Papaya Paprika Parka
	Parsley Pastel Pebble Pecan Pelican Petrel Piano Pickle Pigment Pillow Pinto
	Piston Pivot Pixel Plaza Plum Pogo Pomelo Poncho Porto Praia Pretzel Prism
	Puffin Pulpo Pumice Puzzle Quail Quartz Quillo Quince Quinoa Quiver Rabbit
	Radar Raft Raisin Relay Ribbon Riddle Rocket Rodeo Rondo Ruffle Rumba Runo
	Russet Rustle Saddle Saffron Sage Salmon Salsa Salvo Samba Sandal Satin
	Scallop Sedge Sepia Sequoia Sesame Shale Shingle Siesta Silex Silo Sketch
	Skimmer Slate Sleet Solvo Sonar Sorbet Sorrel Spindle Spruce Stencil Stucco
	Sumac Sundae Surimi Syrup Tablet Taffy Talc Tamale Tamarin Tandem Tapioca
	Tapir Teapot Tender Terrace Thicket Thimble Thistle Thyme Ticket Timber
	Tinder Toffee Tofu Tonic Topaz Torvo Toucan Trellis Triton Trout Truffle
	Tulip Tumble Tundra Tuxedo Ultra Umami Umber Urchin Uvelo Vanilla Vapor
	Velcro Vellum Velvet Verbo Verdin Vesper Viento Vinyl Vireo Volcano Voltio
	Vulto Wafer Waffle Walnut Walrus Warble Wasabi Wattle Weasel Wicker Widget
	Willow Wobble Wombat Woolly Wren Yarrow Yodel Yogurt Yonko Yucca Yuzu Zebra
	Zelko Zenith Zigzag Zinc Zinnia Zircon Zorin Zucco Belko Bexen Bilto Bolen
	Brasko Calto Corvo Delvo Dreno Elvan Embel Fendo Felko Ferlo Gelto Gorsk
	Halvo Hesko Hilden Ilmo Jelto Jurso Kalven Kelso Kesto Kivel Lanzo Lerko
	Lisko Lorvo Malko Mersen Morvo Nirso Norvel Olmen Orsk Parlo Pelso Pirko
	Ralto Relvo Risko Selvo Silko Skelo Sorven Stelo Talvo Telko Tirso Tolven
	Tresko Ulmo Varsk Velmo Vesko Vilto Volmer Welko Wilden Yelmo Yorvo Zalto
	Zelvo Zirko
`);

export const REGEN_HEADS = words(`
	Alu Amvo Aro Avi Azu Ba Belu Boro Bri Cali Cero Cova Da Dari Deno Dova Duro
	Ecru Eko Elo Ena Evo Faro Feru Fi Flo Ga Gemi Glo Hali Hazu Helo Ila Indi
	Iro Jaro Jiro Kaya Ke Kibo Ko Laru Le Lina Lonia Lu Lumi Luma Meru Mi Milo
	Moli Mu Nari Ne Nilo Nova Nu Ori Oru Oto Pako Piko Rali Riko Ro Saba Seru
	Sola Suri Tavi Tiko Tuli Ubi Uro Va Velu Vi Wa Wilo Yaro Yo Zeno Zumi
`);

/** One of each six for a region and head: append them in sixes too. */
export const REGEN_TAILS = words(`
	bay bell bit blue boat bow by cap cat chi clay code cove cub dash day deer
	dew dot duck fern fish flow fox gate gem glen gum hill hop jam jay key kin
	kit lake land lark leaf lid lime line link loft log map may mew mint moon
	moss nap nest net nod note nib oak owl pad paw pen pine pip pod pop port ray
	reed rue run sea sky snow star sun tag tea ten tide tip toe top toy van way
	web wing wink wood
`);
