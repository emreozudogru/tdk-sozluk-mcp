#!/usr/bin/env node
// TDK sözlük sorgusu — MCP sunucusu olmadan, sadece Node 18+ ile çalışır.
// Kullanım:
//   node scripts/tdk.mjs Aksel
//   node scripts/tdk.mjs göz --sozluk=bilim-sanat
//   node scripts/tdk.mjs aksak --json
//
// Not: ozel.sozluk.gov.tr'nin kullandığı api.sozluk.gov.tr uçları tarayıcı
// başlıkları olmadan 403 döner; aşağıdaki başlık kümesi GitHub Actions'ta
// doğrulandı (.github/workflows/check-api.yml).

const OZEL_ORIGIN = "https://ozel.sozluk.gov.tr";
const OZEL_API = "https://api.sozluk.gov.tr";
const GTS_API = "https://sozluk.gov.tr/gts";

const SOZLUKLER = {
	"kisi-ad": "Kişi Adları",
	"bilim-sanat": "Bilim ve Sanat Terimleri",
	ads: "Atasözleri ve Deyimler",
	bati: "Türkçede Batı Kökenli Kelimeler",
	ts: "Tarama",
	ds: "Derleme",
	"yeni-derleme": "Yeni Derleme",
	etms: "Eren Türk Dilinin Etimolojik Sözlüğü",
	"koken-bilgisi": "Köken Bilgisi",
	osmanlica: "Osmanlı Türkçesi",
	lehceler: "Karşılaştırmalı Türk Lehçeleri",
	ls: "TDK Lehçe Sözlükleri",
	hts: "TDK Tarihî Sözlükler",
	ysk: "Yabancı Sözcükler Kılavuzu",
	antonym: "Zıt Anlamlılar",
};

const BASLIKLAR = {
	Accept: "*/*",
	"Accept-Language": "tr-TR,tr;q=0.9",
	Origin: OZEL_ORIGIN,
	Referer: `${OZEL_ORIGIN}/`,
	"Sec-Fetch-Dest": "empty",
	"Sec-Fetch-Mode": "cors",
	"Sec-Fetch-Site": "cross-site",
	"User-Agent":
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
};

const CINSIYET = { 1: "Kadın", 2: "Erkek", 3: "Belirtilmemiş" };

// Kişi Adları kaydında cinsiyet, üst alan `cins`'e (çok cinsli adlarda 3 = belirtilmemiş)
// değil anlam satırlarının `cins` değerine bakılarak bulunur: aynı ad kadın (1) ve erkek (2)
// için ayrı satırlarla gelebilir; ikisi birlikteyse "Kadın ve erkek". Satırlarda bilgi yoksa
// üst alan `cins`'e düşülür.
function kisiCinsiyet(ustCins, anlamlar) {
	const cinsler = new Set();
	for (const an of anlamlar) {
		const c = txt(an && an.cins);
		if (c === "1" || c === "2") cinsler.add(c);
	}
	if (cinsler.has("1") && cinsler.has("2")) return "Kadın ve erkek";
	if (cinsler.size === 1) return CINSIYET[[...cinsler][0]];
	return CINSIYET[ustCins] ?? ustCins;
}

function strip(value) {
	if (typeof value !== "string") return "";
	return value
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

const txt = (v) => (v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v));

// Aynı sözlükte birebir tekrarlanan satırları ilkini koruyarak tekilleştirir.
function tekille(liste) {
	const gorulen = new Set();
	const sonuc = [];
	for (const oge of liste) {
		if (gorulen.has(oge)) continue;
		gorulen.add(oge);
		sonuc.push(oge);
	}
	return sonuc;
}

// Anlam metnindeki dengesiz çift tırnağı (sahipsiz tırnak) kaldırır; anlamı değiştirmez.
function tirnakDuzelt(metin) {
	const t = String(metin ?? "");
	const say = (t.match(/"/g) || []).length;
	if (say % 2 === 0) return t;
	const son = t.lastIndexOf('"');
	return (t.slice(0, son) + t.slice(son + 1)).trim();
}

// Her uç için tek kaydı kısa metne çevirir.
const BICIM = {
	"kisi-ad": (k) => {
		const satirlar = tekille(
			(k.anlamlar ?? []).map((a) => `${a.koken ? `(${txt(a.koken)}) ` : ""}${tirnakDuzelt(txt(a.anlam))}`),
		);
		const cinsiyet = kisiCinsiyet(txt(k.cins), k.anlamlar ?? []);
		return `**${txt(k.ad)}** — Cinsiyet: ${cinsiyet}\n${satirlar.join("\n")}`;
	},
	"bilim-sanat": (k) => {
		const satir = [`**${txt(k.sozcuk)}**: ${tirnakDuzelt(strip(k.anlam))}`];
		if (k.sozluk_ad) satir.push(`Sözlük: ${txt(k.sozluk_ad)}${k.yaytar ? ` (${txt(k.yaytar)})` : ""}`);
		const diller = ["ingiliz", "fransiz", "alman", "latin"]
			.filter((d) => k[d])
			.map((d) => `${d}: ${txt(k[d])}`);
		if (diller.length) satir.push(diller.join(", "));
		return satir.join("\n");
	},
	ads: (k) => `**${txt(k.sozum)}**${k.turu2 ? ` (${txt(k.turu2)})` : ""}\n${tirnakDuzelt(strip(k.anlami))}`,
	bati: (k) => {
		const kok = [k.kistdil, k.dilacik].filter(Boolean).map(txt).join(" ");
		return `**${txt(k.sozcuk)}**${kok ? ` (${kok})` : ""}\n${tirnakDuzelt(strip(k.anlam))}`;
	},
	ts: (k) => {
		const satirlar = tekille(
			(k.tarama ?? []).map((t) => `- ${tirnakDuzelt(strip(t.anlam))}${t.cilt ? ` (cilt ${txt(t.cilt)})` : ""}`),
		);
		return `**${txt(k.kelime)}**\n${satirlar.join("\n")}`;
	},
	ds: (k) => {
		const sehir = strip(k.sehir).replace(/^-/, "");
		return `**${txt(k.madde)}**: ${tirnakDuzelt(strip(k.anlam))}${sehir ? ` — ${sehir}` : ""}`;
	},
	"yeni-derleme": (k) => {
		const satir = [`**${txt(k.madde_basi)}**: ${tirnakDuzelt(strip(k.anlam))}`];
		if (k.derleme_yeri) satir.push(`Yer: ${strip(k.derleme_yeri)}`);
		if (k.ornek) satir.push(`Örnek: ${strip(k.ornek)}`);
		return satir.join("\n");
	},
	"koken-bilgisi": (k) => {
		const satir = [`**${txt(k.word)}**${k.meaning ? `: ${tirnakDuzelt(strip(k.meaning))}` : ""}`];
		if (k.etimology) satir.push(strip(k.etimology));
		return satir.join("\n");
	},
	lehceler: (k) => {
		const diller = Object.keys(k)
			.filter((d) => /^(azerice|baskurtca|kazakca|kirgizca|ozbekce|tatarca|turkmence|uygurca|rusca)\d+$/.test(d) && k[d])
			.map((d) => `${d.replace(/\d+$/, "")}: ${txt(k[d])}`);
		return `**${txt(k.asil)}**${k.turkce ? ` (Türkçe: ${txt(k.turkce)})` : ""}\n${diller.join(", ")}`;
	},
	ls: (k) => `**${txt(k.madde)}**: ${tirnakDuzelt(strip(k.anlam))}${k.sozluk_ad ? `\nSözlük: ${txt(k.sozluk_ad)}` : ""}`,
	hts: (k) =>
		`**${txt(k.madde)}**: ${tirnakDuzelt(strip(k.anlam))}${k.sozluk_ad ? `\nSözlük: ${txt(k.sozluk_ad)}${k.year ? ` (${txt(k.year)})` : ""}` : ""}`,
	ysk: (k) => {
		const satir = [`**${txt(k.kelime)}**${k.koken ? ` (${txt(k.koken)})` : ""}`];
		if (k.karsilik) satir.push(`Karşılık: ${tirnakDuzelt(strip(k.karsilik))}`);
		if (k.anlam) satir.push(`Anlam: ${tirnakDuzelt(strip(k.anlam))}`);
		return satir.join("\n");
	},
	antonym: (k) => `**${txt(k.madde)}**: zıt anlamlıları ${(k.zitAnlamlar ?? []).map(txt).join(", ") || "yok"}`,
	etms: (k) => JSON.stringify(k),
	osmanlica: (k) => JSON.stringify(k),
};

async function ozelSorgula(uc, kelime) {
	const url = `${OZEL_API}/${uc}?ara=${encodeURIComponent(kelime)}&searchType=web`;
	const yanit = await fetch(url, { headers: BASLIKLAR });
	if (!yanit.ok) throw new Error(`${uc}: HTTP ${yanit.status}`);
	return yanit.json();
}

async function gtsSorgula(kelime) {
	const yanit = await fetch(`${GTS_API}?ara=${encodeURIComponent(kelime)}`, {
		headers: { Accept: "application/json", "User-Agent": "tdk-sozluk-skill/1.0" },
	});
	if (!yanit.ok) return [];
	const veri = await yanit.json();
	return Array.isArray(veri) ? veri : [];
}

function gtsBicim(maddeler) {
	const bloklar = maddeler.map((m) => {
		const anlamSatirlari = (m.anlamlarListe ?? []).map((a) => {
			const ozellik = (a.ozelliklerListe ?? []).map((o) => o.kisa_adi).filter(Boolean).join(", ");
			const ornek = (a.orneklerListe ?? [])
				.map((o) => {
					const yazar = (o.yazar ?? []).map((y) => y.kisa_adi).filter(Boolean).join(", ");
					return `  - Örnek: "${strip(o.ornek)}"${yazar ? ` (${yazar})` : ""}`;
				})
				.join("\n");
			return `${ozellik ? `(${ozellik}) ` : ""}${tirnakDuzelt(strip(a.anlam))}${ornek ? `\n${ornek}` : ""}`;
		});
		const anlamlar = tekille(anlamSatirlari).map((s, i) => `${i + 1}. ${s}`);
		const satirlar = [`### ${m.lisan ? `${m.lisan} ` : ""}${m.madde ?? ""}`, anlamlar.join("\n")];
		if (m.birlesikler) satirlar.push(`Birleşikler: ${m.birlesikler}`);
		if (m.atasozu?.length) satirlar.push(`Atasözü/deyim: ${m.atasozu.map((a) => a.madde).filter(Boolean).join("; ")}`);
		return satirlar.filter(Boolean).join("\n");
	});
	return tekille(bloklar).join("\n\n");
}

async function main() {
	const args = process.argv.slice(2);
	const kelime = args.find((a) => !a.startsWith("--"));
	if (!kelime) {
		console.error("kullanım: node scripts/tdk.mjs KELİME [--sozluk=uc] [--json]");
		process.exit(1);
	}
	const jsonCikti = args.includes("--json");
	const seciliUc = args
		.find((a) => a.startsWith("--sozluk="))
		?.split("=")[1]
		?.trim();

	const uclar = seciliUc ? (SOZLUKLER[seciliUc] ? [seciliUc] : []) : Object.keys(SOZLUKLER);
	if (seciliUc && uclar.length === 0) {
		console.error(`bilinmeyen sözlük: ${seciliUc}\ngeçerli: ${Object.keys(SOZLUKLER).join(", ")}`);
		process.exit(1);
	}

	const ham = { kelime, sozlukler: {}, gts: null };
	const parcalar = [];

	const gtsPromise = gtsSorgula(kelime).catch(() => []);
	const ozelPromise = Promise.all(
		uclar.map(async (uc) => {
			try {
				const veri = await ozelSorgula(uc, kelime);
				const liste = Array.isArray(veri) ? veri : veri && typeof veri === "object" ? [veri] : [];
				ham.sozlukler[uc] = liste;
				if (liste.length === 0) return null;
				const govde = tekille(liste.slice(0, 5).map((k) => BICIM[uc](k))).join("\n\n");
				const ek = liste.length > 5 ? `\n\n(${liste.length} sonuçtan ilk 5 tanesi)` : "";
				return `## ${SOZLUKLER[uc]} (${liste.length} sonuç)\n${govde}${ek}`;
			} catch (e) {
				ham.sozlukler[uc] = { error: String(e) };
				return null;
			}
		}),
	);

	const [gts, ozel] = await Promise.all([gtsPromise, ozelPromise]);
	ham.gts = gts;
	if (gts.length) parcalar.push(`## Güncel Türkçe Sözlük\n${gtsBicim(gts)}`);
	parcalar.push(...ozel.filter(Boolean));

	if (jsonCikti) {
		console.log(JSON.stringify(ham, null, 2));
		return;
	}

	if (parcalar.length === 0) {
		console.log(`# TDK: ${kelime}\n\nHiçbir sözlükte sonuç bulunamadı.`);
		return;
	}
	console.log(`# TDK: ${kelime}\n\n${parcalar.join("\n\n")}`);
}

main().catch((e) => {
	console.error(`hata: ${e instanceof Error ? e.message : String(e)}`);
	process.exit(2);
});
