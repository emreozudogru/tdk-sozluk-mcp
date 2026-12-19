import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

const OZEL_ORIGIN = "https://ozel.sozluk.gov.tr";
const OZEL_API = "https://api.sozluk.gov.tr";
const GTS_API = "https://sozluk.gov.tr/gts";

// ozel.sozluk.gov.tr sayfasının sorguladığı özel sözlük uçları.
// Düzen: [uç adı, Türkçe sözlük adı]
const OZEL_SOZLUKLER = [
	["kisi-ad", "Kişi Adları"],
	["bilim-sanat", "Bilim ve Sanat Terimleri"],
	["ads", "Atasözleri ve Deyimler"],
	["bati", "Türkçede Batı Kökenli Kelimeler"],
	["ts", "Tarama"],
	["ds", "Derleme"],
	["yeni-derleme", "Yeni Derleme"],
	["etms", "Eren Türk Dilinin Etimolojik Sözlüğü"],
	["koken-bilgisi", "Köken Bilgisi"],
	["osmanlica", "Osmanlı Türkçesi"],
	["lehceler", "Karşılaştırmalı Türk Lehçeleri"],
	["ls", "TDK Lehçe Sözlükleri"],
	["hts", "TDK Tarihî Sözlükler"],
	["ysk", "Yabancı Sözcükler Kılavuzu"],
	["antonym", "Zıt Anlamlılar"],
] as const;

type OzelUc = (typeof OZEL_SOZLUKLER)[number][0];

const ozelUcAdlari = OZEL_SOZLUKLER.map(([uc]) => uc) as [OzelUc, ...OzelUc[]];

type Json = unknown;

function stripHtml(s: unknown): string {
	if (typeof s !== "string") return "";
	return s
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<[^>]+>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function toStr(v: unknown): string {
	if (v === null || v === undefined) return "";
	return typeof v === "string" ? v : JSON.stringify(v);
}

// Aynı sözlükte birebir tekrarlanan satırları ilkini koruyarak tekilleştirir.
function tekille<T>(liste: T[]): T[] {
	const gorulen = new Set<T>();
	const sonuc: T[] = [];
	for (const oge of liste) {
		if (gorulen.has(oge)) continue;
		gorulen.add(oge);
		sonuc.push(oge);
	}
	return sonuc;
}

// Anlam metnindeki dengesiz çift tırnağı (sahipsiz tırnak) kaldırır; anlamı değiştirmez.
function tirnakDuzelt(metin: string): string {
	const say = (metin.match(/"/g) ?? []).length;
	if (say % 2 === 0) return metin;
	const son = metin.lastIndexOf('"');
	return (metin.slice(0, son) + metin.slice(son + 1)).trim();
}

const CINSIYET: Record<string, string> = {
	"1": "Kadın",
	"2": "Erkek",
	"3": "Belirtilmemiş",
};

// Kişi Adları kaydında cinsiyet, üst alan `cins`'e (çok cinsli adlarda 3 = belirtilmemiş)
// değil anlam satırlarının `cins` değerine bakılarak bulunur: aynı ad kadın (1) ve erkek (2)
// için ayrı satırlarla gelebilir; ikisi birlikteyse "Kadın ve erkek". Satırlarda bilgi yoksa
// üst alan `cins`'e düşülür.
function kisiCinsiyet(ustCins: string, anlamlar: Record<string, Json>[]): string {
	const cinsler = new Set<string>();
	for (const an of anlamlar) {
		const c = toStr(an.cins);
		if (c === "1" || c === "2") cinsler.add(c);
	}
	if (cinsler.has("1") && cinsler.has("2")) return "Kadın ve erkek";
	if (cinsler.size === 1) return CINSIYET[[...cinsler][0]];
	return CINSIYET[ustCins] ?? ustCins;
}

// Her uç için tek bir kaydı kısa metne çeviren biçimlendiriciler.
const BICIMLENDIRICILER: Record<OzelUc, (k: Record<string, Json>) => string> = {
	"kisi-ad": (k) => {
		const anlamlar = Array.isArray(k.anlamlar) ? k.anlamlar : [];
		const satirlar = tekille(
			anlamlar.map((a) => {
				const an = a as Record<string, Json>;
				const kok = an.koken ? `(${toStr(an.koken)}) ` : "";
				return `${kok}${tirnakDuzelt(toStr(an.anlam))}`;
			}),
		);
		const cinsiyet = kisiCinsiyet(toStr(k.cins), anlamlar as Record<string, Json>[]);
		return `**${toStr(k.ad)}** — Cinsiyet: ${cinsiyet}\n${satirlar.join("\n")}`;
	},
	"bilim-sanat": (k) => {
		const satir = [`**${toStr(k.sozcuk)}**: ${tirnakDuzelt(stripHtml(k.anlam))}`];
		if (k.sozluk_ad) satir.push(`Sözlük: ${toStr(k.sozluk_ad)}${k.yaytar ? ` (${toStr(k.yaytar)})` : ""}`);
		const diller = ["ingiliz", "fransiz", "alman", "latin"]
			.filter((d) => k[d])
			.map((d) => `${d}: ${toStr(k[d])}`);
		if (diller.length) satir.push(diller.join(", "));
		return satir.join("\n");
	},
	"ads": (k) => {
		const tur = k.turu2 ? ` (${toStr(k.turu2)})` : "";
		return `**${toStr(k.sozum)}**${tur}\n${tirnakDuzelt(stripHtml(k.anlami))}`;
	},
	"bati": (k) => {
		const kok = [k.kistdil, k.dilacik].filter(Boolean).map(toStr).join(" ");
		return `**${toStr(k.sozcuk)}**${kok ? ` (${kok})` : ""}\n${tirnakDuzelt(stripHtml(k.anlam))}`;
	},
	"ts": (k) => {
		const tarama = Array.isArray(k.tarama) ? k.tarama : [];
		const anlamlar = tekille(
			tarama.map((t) => {
				const tt = t as Record<string, Json>;
				return `- ${tirnakDuzelt(stripHtml(tt.anlam))}${tt.cilt ? ` (cilt ${toStr(tt.cilt)})` : ""}`;
			}),
		);
		return `**${toStr(k.kelime)}**\n${anlamlar.join("\n")}`;
	},
	"ds": (k) => {
		const sehir = stripHtml(k.sehir).replace(/^-/, "");
		return `**${toStr(k.madde)}**: ${tirnakDuzelt(stripHtml(k.anlam))}${sehir ? ` — ${sehir}` : ""}`;
	},
	"yeni-derleme": (k) => {
		const satir = [`**${toStr(k.madde_basi)}**: ${tirnakDuzelt(stripHtml(k.anlam))}`];
		if (k.derleme_yeri) satir.push(`Yer: ${stripHtml(k.derleme_yeri)}`);
		if (k.ornek) satir.push(`Örnek: ${stripHtml(k.ornek)}`);
		return satir.join("\n");
	},
	"koken-bilgisi": (k) => {
		const satir = [`**${toStr(k.word)}**${k.meaning ? `: ${tirnakDuzelt(stripHtml(k.meaning))}` : ""}`];
		if (k.etimology) satir.push(stripHtml(k.etimology));
		return satir.join("\n");
	},
	"lehceler": (k) => {
		const diller = Object.keys(k)
			.filter((d) => /^(azerice|baskurtca|kazakca|kirgizca|ozbekce|tatarca|turkmence|uygurca|rusca)\d+$/.test(d) && k[d])
			.map((d) => `${d.replace(/\d+$/, "")}: ${toStr(k[d])}`);
		return `**${toStr(k.asil)}**${k.turkce ? ` (Türkçe: ${toStr(k.turkce)})` : ""}\n${diller.join(", ")}`;
	},
	"ls": (k) => {
		const satir = [`**${toStr(k.madde)}**: ${tirnakDuzelt(stripHtml(k.anlam))}`];
		if (k.sozluk_ad) satir.push(`Sözlük: ${toStr(k.sozluk_ad)}`);
		return satir.join("\n");
	},
	"hts": (k) => {
		const satir = [`**${toStr(k.madde)}**: ${tirnakDuzelt(stripHtml(k.anlam))}`];
		if (k.sozluk_ad) satir.push(`Sözlük: ${toStr(k.sozluk_ad)}${k.year ? ` (${toStr(k.year)})` : ""}`);
		return satir.join("\n");
	},
	"ysk": (k) => {
		const satir = [`**${toStr(k.kelime)}**${k.koken ? ` (${toStr(k.koken)})` : ""}`];
		if (k.karsilik) satir.push(`Karşılık: ${tirnakDuzelt(stripHtml(k.karsilik))}`);
		if (k.anlam) satir.push(`Anlam: ${tirnakDuzelt(stripHtml(k.anlam))}`);
		return satir.join("\n");
	},
	"antonym": (k) => {
		const zit = Array.isArray(k.zitAnlamlar) ? k.zitAnlamlar.map(toStr) : [];
		return `**${toStr(k.madde)}**: zıt anlamlıları ${zit.length ? zit.join(", ") : "yok"}`;
	},
	"etms": (k) => JSON.stringify(k),
	"osmanlica": (k) => JSON.stringify(k),
};

async function ozelSorgula(uc: OzelUc, kelime: string): Promise<Json> {
	const url = `${OZEL_API}/${uc}?ara=${encodeURIComponent(kelime)}&searchType=web`;
	// Ölçüm (.github/workflows/check-api.yml): Origin+Referer+tarayıcı UA tek başına yetmiyor (403);
	// Sec-Fetch-* başlıkları da gönderilince 200 döndürüyor. Bu küme o çalışan durumu kopyalar.
	const yanit = await fetch(url, {
		headers: {
			Accept: "*/*",
			"Accept-Language": "tr-TR,tr;q=0.9",
			Origin: OZEL_ORIGIN,
			Referer: `${OZEL_ORIGIN}/`,
			"Sec-Fetch-Dest": "empty",
			"Sec-Fetch-Mode": "cors",
			"Sec-Fetch-Site": "cross-site",
			"User-Agent":
				"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
		},
	});
	if (!yanit.ok) {
		throw new Error(`TDK API ${uc} ucu ${yanit.status} döndürdü`);
	}
	return (await yanit.json()) as Json;
}

async function ozelAra(kelime: string, uc: OzelUc, limit: number): Promise<string> {
	const ad = OZEL_SOZLUKLER.find(([u]) => u === uc)?.[1] ?? uc;
	let veri: Json;
	try {
		veri = await ozelSorgula(uc, kelime);
	} catch (e) {
		return `## ${ad}\nHata: ${e instanceof Error ? e.message : String(e)}`;
	}
	const liste = Array.isArray(veri) ? veri : veri && typeof veri === "object" ? [veri] : [];
	if (liste.length === 0) return `## ${ad}\nSonuç yok.`;
	const bicimle = BICIMLENDIRICILER[uc];
	const gosterilen = liste.slice(0, limit);
	const govde = tekille(gosterilen.map((k) => bicimle(k as Record<string, Json>))).join("\n\n");
	const ek = liste.length > limit ? `\n\n(${liste.length} sonuçtan ilk ${limit} tanesi gösteriliyor)` : "";
	return `## ${ad} (${liste.length} sonuç)\n${govde}${ek}`;
}

type GtsAnlam = {
	anlam?: string;
	ozelliklerListe?: { kisa_adi?: string }[];
	orneklerListe?: { ornek?: string; yazar?: { kisa_adi?: string }[] }[];
};

type GtsMadde = {
	madde?: string;
	lisan?: string;
	birlesikler?: string;
	anlamlarListe?: GtsAnlam[];
	atasozu?: { madde?: string }[];
};

function gtsBicimle(maddeler: GtsMadde[]): string {
	const bloklar = maddeler.map((m) => {
		const anlamSatirlari = (m.anlamlarListe ?? []).map((a) => {
			const ozellik = (a.ozelliklerListe ?? []).map((o) => o.kisa_adi).filter(Boolean).join(", ");
			const anlam = tirnakDuzelt(stripHtml(a.anlam));
			const ornek = (a.orneklerListe ?? [])
				.map((o) => {
					const yazar = (o.yazar ?? []).map((y) => y.kisa_adi).filter(Boolean).join(", ");
					return `  - Örnek: "${stripHtml(o.ornek)}"${yazar ? ` (${yazar})` : ""}`;
				})
				.join("\n");
			return `${ozellik ? `(${ozellik}) ` : ""}${anlam}${ornek ? `\n${ornek}` : ""}`;
		});
		const anlamlar = tekille(anlamSatirlari).map((s, i) => `${i + 1}. ${s}`);
		const satirlar = [`### ${m.lisan ? `${m.lisan} ` : ""}${m.madde ?? ""}`, anlamlar.join("\n")];
		if (m.birlesikler) satirlar.push(`Birleşikler: ${m.birlesikler}`);
		if (m.atasozu?.length) satirlar.push(`Atasözü/deyim: ${m.atasozu.map((a) => a.madde).filter(Boolean).join("; ")}`);
		return satirlar.filter(Boolean).join("\n");
	});
	return tekille(bloklar).join("\n\n");
}

async function gtsAra(kelime: string): Promise<string> {
	const url = `${GTS_API}?ara=${encodeURIComponent(kelime)}`;
	let yanit: Response;
	try {
		yanit = await fetch(url, {
			headers: {
				Accept: "application/json",
				"User-Agent": "tdk-sozluk-mcp/1.0 (+https://github.com/emreozudogru/tdk-sozluk-mcp)",
			},
		});
	} catch (e) {
		return `Güncel Türkçe Sözlük'e ulaşılamadı: ${e instanceof Error ? e.message : String(e)}`;
	}
	if (yanit.status === 404) return `Güncel Türkçe Sözlük'te "${kelime}" bulunamadı.`;
	if (!yanit.ok) return `Güncel Türkçe Sözlük ${yanit.status} döndürdü.`;
	const veri = (await yanit.json()) as Json;
	if (veri && typeof veri === "object" && !Array.isArray(veri) && (veri as { error?: string }).error) {
		return `Güncel Türkçe Sözlük'te "${kelime}" bulunamadı.`;
	}
	const liste = Array.isArray(veri) ? (veri as GtsMadde[]) : [];
	if (liste.length === 0) return `Güncel Türkçe Sözlük'te "${kelime}" bulunamadı.`;
	return `## Güncel Türkçe Sözlük: ${kelime}\n\n${gtsBicimle(liste)}`;
}

function createServer() {
	const server = new McpServer({
		name: "tdk-sozluk-mcp",
		version: "1.0.0",
	});

	server.registerTool(
		"tdk_gts_ara",
		{
			title: "Güncel Türkçe Sözlük'te ara",
			description:
				"Türk Dil Kurumu Güncel Türkçe Sözlük'te (sozluk.gov.tr) bir kelimeyi arar. Anlamlar, özellik etiketleri, örnek cümleler, birleşik kelimeler ve ilgili atasözü/deyimleri döndürür.",
			inputSchema: z.object({
				kelime: z.string().min(1).describe("Aranacak kelime veya kelime grubu"),
			}),
		},
		async ({ kelime }) => ({
			content: [{ type: "text", text: await gtsAra(kelime.trim()) }],
		}),
	);

	server.registerTool(
		"tdk_ozel_sozluk_ara",
		{
			title: "TDK özel sözlüklerinde ara",
			description:
				"Türk Dil Kurumu Özel Amaçlı Sözlükler'de (ozel.sozluk.gov.tr) bir kelimeyi arar: Kişi Adları, Bilim ve Sanat Terimleri, Atasözleri ve Deyimler, Tarama, Derleme, Yeni Derleme, Eren Etimoloji, Köken Bilgisi, Osmanlı Türkçesi, Karşılaştırmalı Lehçeler, TDK Lehçe ve Tarihî Sözlükler, Yabancı Sözcükler Kılavuzu, Zıt Anlamlılar. sozluk parametresi verilmezse hepsine bakar.",
			inputSchema: z.object({
				kelime: z.string().min(1).describe("Aranacak kelime"),
				sozluk: z
					.enum(["tumu", ...ozelUcAdlari])
					.optional()
					.describe(
						"Tek bir sözlük seçilebilir. Uç adları: kisi-ad (Kişi Adları), bilim-sanat (Bilim ve Sanat Terimleri), ads (Atasözleri ve Deyimler), bati (Batı Kökenli Kelimeler), ts (Tarama), ds (Derleme), yeni-derleme (Yeni Derleme), etms (Eren Etimoloji), koken-bilgisi (Köken Bilgisi), osmanlica (Osmanlı Türkçesi), lehceler (Karşılaştırmalı Lehçeler), ls (TDK Lehçe Sözlükleri), hts (TDK Tarihî Sözlükler), ysk (Yabancı Sözcükler Kılavuzu), antonym (Zıt Anlamlılar). Varsayılan: tumu.",
					),
				limit: z
					.number()
					.int()
					.min(1)
					.max(20)
					.optional()
					.describe("Her sözlük için gösterilecek en fazla sonuç sayısı (varsayılan 5)"),
			}),
		},
		async ({ kelime, sozluk, limit }) => {
			const k = kelime.trim();
			const secili = sozluk && sozluk !== "tumu" ? [sozluk] : [...ozelUcAdlari];
			const parcalar = await Promise.all(secili.map((uc) => ozelAra(k, uc, limit ?? 5)));
			const baslik = `# TDK Özel Sözlükler: ${k}`;
			const govde = parcalar
				.filter((p) => !p.endsWith("Sonuç yok."))
				.join("\n\n");
			const text = govde
				? `${baslik}\n\n${govde}`
				: `${baslik}\n\nSeçilen sözlüklerde "${k}" için sonuç bulunamadı.`;
			return { content: [{ type: "text", text }] };
		},
	);

	return server;
}

const handler = createMcpHandler(createServer);

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext) {
		const url = new URL(request.url);
		if (url.pathname === "/" && request.method === "GET" && !url.searchParams.has("kelime")) {
			return new Response(
				"tdk-sozluk-mcp — MCP uç noktası: /mcp\nHızlı deneme: /ara?kelime=Aksel&sozluk=kisi-ad (sozluk=all için tümü)\n",
				{ headers: { "content-type": "text/plain; charset=utf-8" } },
			);
		}
		// Tarayıcıdan hızlı deneme için ham JSON köprüsü.
		const kelime = url.searchParams.get("kelime");
		if (url.pathname === "/ara" && request.method === "GET" && kelime) {
			const sozluk = url.searchParams.get("sozluk") ?? "all";
			try {
				if (sozluk === "gts") {
					const yanit = await fetch(`${GTS_API}?ara=${encodeURIComponent(kelime)}`);
					return new Response(await yanit.text(), {
						status: yanit.status,
						headers: { "content-type": "application/json; charset=utf-8" },
					});
				}
				const uclar = sozluk === "all" ? [...ozelUcAdlari] : [sozluk as OzelUc];
				const sonuc: Record<string, Json> = {};
				await Promise.all(
					uclar.map(async (uc) => {
						try {
							sonuc[uc] = await ozelSorgula(uc, kelime);
						} catch (e) {
							sonuc[uc] = { error: e instanceof Error ? e.message : String(e) };
						}
					}),
				);
				return new Response(JSON.stringify(sonuc, null, 2), {
					headers: { "content-type": "application/json; charset=utf-8" },
				});
			} catch (e) {
				return new Response(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), {
					status: 502,
					headers: { "content-type": "application/json; charset=utf-8" },
				});
			}
		}
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler<Env>;
