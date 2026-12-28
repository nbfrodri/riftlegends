// The invented fragments of the regens' nicks (plan 16, N1): a head and a tail,
// 3 to 12 characters together. No two pairs give the same nick, nor one of an
// AI manager's. The tails go in sixes, one of each six for a region and head,
// so two regions never share a nick: append them by whole sixes, at the end.

const words = (list: string) => list.trim().split(/\s+/);

export const REGEN_HEADS = words(`
	Abri Aeko Alu Amvo Anki Aspo Avi Azu Baro Belu Biri Blae Boro Bryo
	Cali Cera Chiro Cova Crysa Cyno Dari Deno Dova Duro Echo Edra Eki Elo
	Ember Enzu Ero Evo Faro Feru Finra Flo Frae Frosta Fyra Garo Gemi Glae
	Glo Gryo Hako Haze Helio Hexa Hiro Hydra Iko Indi Inka Iro Jaro Jeku
	Jiro Juno Kaelo Kemo Kibo Kova Kryo Kyro Laru Levi Liro Loka Luma Lyra
	Mako Meru Miko Moki Muro Myra Naro Neko Nimo Nova Nyra Obli Oku Omra
	Onyx Opi Orbi Oxa Pako Peri Piko Polo Pryo Quasa Qui Rako Remi Riko
	Roku Ryo Sabo Seru Shiro Sigma Skae Solu Sparo Stra Suro Syro Taro Tempo
	Tiko Toka Trivo Tyra Ubi Umbra Uro Vako Vela Viro Volta Vyra Waro Wiso
	Xelo Xiro Yami Yoru Yuko Zaro Zeno Ziro Zumi
`);

export const REGEN_TAILS = words(`
	bax bex blyn bryx byte cade cast chi cinder clash cloud crest
	dash delt dex drift drox dune fable falk fell fennel fern flick
	flint flux fold forge frost fume gale gax ghast gleam glide glint
	glyph graze grove gust haven hawk helm hex howl husk jab
	jolt jump kade kelp kern kit knot kyn lance larc latch leaf
	lex link loft loom lux lynx maze mint mist moss myth nack
	nebb nell node norr null nyx pact path plank pollen phase pike
	pine ping pix plume prism pulse quake quartz quest quill rail ram
	reef rend rift rook rove rush sage sable scale shade shard sling
	snap spark spire sprout stoat storm swift swoop talon tarn tide toss
	trace trek tusk vale vault veil verse vine volt wane warp whisk
	wing wisp wolf wren yarn yonder zap zeal zest zephyr zone zoom zyx
`);
