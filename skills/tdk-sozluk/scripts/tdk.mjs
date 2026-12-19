#!/usr/bin/env node
// TDK sözlük sorgusu — yalnız Node 18+ ile çalışır.
// Kullanım:
//   node skills/tdk-sozluk/scripts/tdk.mjs Aksel
//   node skills/tdk-sozluk/scripts/tdk.mjs --sozluk=kisi-ad -- Mahmut
//   node skills/tdk-sozluk/scripts/tdk.mjs --sozluk=gts -- göz
//   node skills/tdk-sozluk/scripts/tdk.mjs --json Aksel
//
// Not: ozel.sozluk.gov.tr'nin kullandığı api.sozluk.gov.tr uçları tarayıcı
// başlıkları olmadan 403 döner; aşağıdaki başlık kümesi bu kısıtı aşmak için kullanılır.

import { pathToFileURL } from "node:url";

const OZEL_ORIGIN = "https://ozel.sozluk.gov.tr";
const OZEL_API = "https://api.sozluk.gov.tr";
const GTS_SITE = "https://sozluk.gov.tr/";
const TIMEOUT_MS = 8000;

const OZEL_SOZLUKLER = {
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

const SOZLUKLER = {
	gts: "Güncel Türkçe Sözlük",
	tumu: "Tüm sözlükler",
	...OZEL_SOZLUKLER,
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

// Kişi Adları kaydında cinsiyet, üst alan `cins`'e (çok cinsli adlarda 3 = belirtilmemiş)
// değil anlam satırlarının `cins` değerine bakılarak bulunur: aynı ad kadın (1) ve erkek (2)
// için ayrı satırlarla gelebilir; ikisi birlikteyse "Kadın ve erkek". Satırlarda bilgi yoksa
// üst alan `cins`'e düşülür.
function kisiCinsiyet(ustCins, anlamlar) {
	const cinsler = new Set();
	for (const an of liste(anlamlar)) {
		const c = txt(an && an.cins);
		if (c === "1" || c === "2") cinsler.add(c);
	}
	if (cinsler.has("1") && cinsler.has("2")) return "Kadın ve erkek";
	if (cinsler.size === 1) return CINSIYET[[...cinsler][0]];
	return CINSIYET[ustCins] ?? (ustCins || "Belirtilmemiş");
}

// Aynı sözlükte birebir tekrarlanan satırları ilkini koruyarak tekilleştirir.
function tekille(dizi) {
	const gorulen = new Set();
	const sonuc = [];
	for (const oge of dizi) {
		if (gorulen.has(oge)) continue;
		gorulen.add(oge);
		sonuc.push(oge);
	}
	return sonuc;
}

// İsteğe bağlı örnek/yazar listesi eksik olsa bile doğrulanmış anlamı kaybetme.
const liste = (value) => (Array.isArray(value) ? value : []);

// Anlam metnindeki dengesiz çift tırnağı (sahipsiz tırnak) kaldırır; anlamı değiştirmez.
function tirnakDuzelt(metin) {
	const t = String(metin ?? "");
	const say = (t.match(/"/g) || []).length;
	if (say % 2 === 0) return t;
	const son = t.lastIndexOf('"');
	return (t.slice(0, son) + t.slice(son + 1)).trim();
}

// Her özel sözlük ucu için tek kaydı kısa metne çevirir.
const BICIM = {
	"kisi-ad": (k) => {
		const satirlar = tekille(
			liste(k.anlamlar).map((a) => `${a?.koken ? `(${txt(a.koken)}) ` : ""}${tirnakDuzelt(strip(txt(a?.anlam)))}`),
		);
		const cinsiyet = kisiCinsiyet(txt(k.cins), k.anlamlar);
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
			liste(k.tarama).map((t) => `- ${tirnakDuzelt(strip(t?.anlam))}${t?.cilt ? ` (cilt ${txt(t.cilt)})` : ""}`),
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
	antonym: (k) => `**${txt(k.madde)}**: zıt anlamlıları ${liste(k.zitAnlamlar).map(txt).join(", ") || "yok"}`,
	etms: (k) => JSON.stringify(k),
	osmanlica: (k) => JSON.stringify(k),
};

function gtsBicim(maddeler) {
	const bloklar = maddeler.map((m) => {
		const anlamSatirlari = m.anlamlarListe.map((a) => {
			const ozellik = liste(a.ozelliklerListe).map((o) => strip(o?.kisa_adi)).filter(Boolean).join(", ");
			const ornek = liste(a.orneklerListe)
				.flatMap((o) => {
					const metin = strip(o?.ornek);
					if (!metin) return [];
					const yazar = liste(o.yazar).map((y) => strip(y?.kisa_adi)).filter(Boolean).join(", ");
					return [`  - Örnek: "${metin}"${yazar ? ` (${yazar})` : ""}`];
				})
				.join("\n");
			return `${ozellik ? `(${ozellik}) ` : ""}${tirnakDuzelt(strip(a.anlam))}${ornek ? `\n${ornek}` : ""}`;
		});
		const anlamlar = tekille(anlamSatirlari).map((s, i) => `${i + 1}. ${s}`);
		// GTS'nin "kac" alanı aynı yazılışa sahip ayrı maddeleri ayırır; 0 tek maddedir.
		const sira = /^\d+$/.test(String(m.kac)) && Number(m.kac) > 0 ? ` (${m.kac})` : "";
		const baslik = `### ${[strip(m.lisan), strip(m.madde)].filter(Boolean).join(" ")}${sira}`;
		const satirlar = [baslik, anlamlar.join("\n")];
		if (strip(m.birlesikler)) satirlar.push(`Birleşikler: ${strip(m.birlesikler)}`);
		const deyimler = liste(m.atasozu).map((a) => strip(a?.madde)).filter(Boolean);
		if (deyimler.length) satirlar.push(`Atasözü/deyim: ${deyimler.join("; ")}`);
		return satirlar.join("\n");
	});
	return tekille(bloklar).join("\n\n");
}

function parseArgs(args) {
	let kelime;
	let sozluk = "tumu";
	let json = false;
	let secildi = false;
	let positional = false;
	for (const arg of args) {
		if (!positional && arg === "--") positional = true;
		else if (!positional && arg === "--json") json = true;
		else if (!positional && arg.startsWith("--sozluk=")) {
			if (secildi) throw new Error("Yalnız bir --sozluk seçilebilir.");
			sozluk = arg.slice("--sozluk=".length).trim();
			secildi = true;
		} else if (!positional && arg.startsWith("--")) throw new Error("Bilinmeyen seçenek.");
		else if (kelime !== undefined) throw new Error("Çok sözcüklü sorguyu tek argüman olarak verin.");
		else kelime = arg.trim().normalize("NFC");
	}
	if (!kelime || kelime.length > 200 || /[\u0000-\u001f\u007f]/u.test(kelime) || /[\uD800-\uDFFF]/u.test(kelime)) {
		throw new Error("1–200 karakterlik tek satır sorgu girin.");
	}
	if (!Object.hasOwn(SOZLUKLER, sozluk)) {
		throw new Error("Bilinmeyen sözlük. Geçerli: " + Object.keys(SOZLUKLER).join(", "));
	}
	return { kelime, sozluk, json };
}

function isGtsHit(m) {
	return (
		m &&
		typeof m.madde === "string" &&
		m.madde.trim() &&
		Array.isArray(m.anlamlarListe) &&
		m.anlamlarListe.length > 0 &&
		m.anlamlarListe.every((a) => a && strip(a.anlam))
	);
}

const encParam = (s) => encodeURIComponent(s).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"));

async function gtsSorgula(kelime, fetchImpl, timeoutMs) {
	const kaynak = SOZLUKLER.gts;
	const url = `${GTS_SITE}gts?ara=${encParam(kelime)}`;
	const signal = AbortSignal.timeout(timeoutMs);
	try {
		const res = await fetchImpl(url, { headers: { Accept: "application/json" }, signal });
		// Bir HTTP hatası, sözlük maddesinin bulunmadığının kanıtı değildir.
		if (!res.ok) return { durum: "hata", kaynak, url, neden: "http", http: res.status };
		let veri;
		try {
			veri = await res.json();
		} catch {
			return { durum: "hata", kaynak, url, neden: signal.aborted ? "zaman_asimi" : "bicim" };
		}
		if (
			(Array.isArray(veri) && veri.length === 0) ||
			(veri && !Array.isArray(veri) && veri.error === "Sonuç bulunamadı")
		) {
			return { durum: "sonuc_yok", kaynak, url, veri };
		}
		if (!Array.isArray(veri) || !veri.every(isGtsHit)) {
			return { durum: "hata", kaynak, url, neden: "bicim" };
		}
		return { durum: "bulundu", kaynak, url, veri };
	} catch {
		return { durum: "hata", kaynak, url, neden: signal.aborted ? "zaman_asimi" : "ag" };
	}
}

async function ozelSorgula(uc, kelime, fetchImpl, timeoutMs) {
	const kaynak = OZEL_SOZLUKLER[uc];
	const url = `${OZEL_API}/${uc}?ara=${encParam(kelime)}&searchType=web`;
	const signal = AbortSignal.timeout(timeoutMs);
	try {
		const res = await fetchImpl(url, { headers: BASLIKLAR, signal });
		if (!res.ok) return { durum: "hata", kaynak, url, neden: "http", http: res.status };
		let veri;
		try {
			veri = await res.json();
		} catch {
			return { durum: "hata", kaynak, url, neden: signal.aborted ? "zaman_asimi" : "bicim" };
		}
		if (
			(Array.isArray(veri) && veri.length === 0) ||
			(veri && !Array.isArray(veri) && veri.error === "Sonuç bulunamadı")
		) {
			return { durum: "sonuc_yok", kaynak, url, veri };
		}
		if (Array.isArray(veri)) {
			if (!veri.every((k) => k && typeof k === "object" && !Array.isArray(k))) {
				return { durum: "hata", kaynak, url, neden: "bicim" };
			}
			return { durum: "bulundu", kaynak, url, veri };
		}
		if (veri && typeof veri === "object" && !veri.error) {
			return { durum: "bulundu", kaynak, url, veri };
		}
		return { durum: "hata", kaynak, url, neden: "bicim" };
	} catch {
		return { durum: "hata", kaynak, url, neden: signal.aborted ? "zaman_asimi" : "ag" };
	}
}

const hataMetni = ({ neden, http }) =>
	"Sorgu doğrulanamadı (" +
	{ http: `HTTP ${http}`, zaman_asimi: "zaman aşımı", ag: "ağ hatası", bicim: "beklenmeyen yanıt" }[neden] +
	").";

const inline = (s) => s.replace(/[\\`*_{}\[\]<>()#|]/gu, "\\$&");

export async function run(args, { fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
	let istek;
	try {
		istek = parseArgs(args);
	} catch (e) {
		return { code: 1, stderr: `${e.message}\nKullanım: node tdk.mjs [--sozluk=uç] [--json] KELİME` };
	}
	const { kelime, sozluk, json } = istek;
	const uclar = sozluk === "gts" ? [] : sozluk === "tumu" ? Object.keys(OZEL_SOZLUKLER) : [sozluk];
	const gtsSor = sozluk === "gts" || sozluk === "tumu";

	const sonuc = { kelime, sozluk, gts: null, sozlukler: {} };
	const [gts, ozelSonuclar] = await Promise.all([
		gtsSor ? gtsSorgula(kelime, fetchImpl, timeoutMs) : Promise.resolve(null),
		Promise.all(uclar.map(async (uc) => [uc, await ozelSorgula(uc, kelime, fetchImpl, timeoutMs)])),
	]);
	sonuc.gts = gts;
	for (const [uc, veri] of ozelSonuclar) {
		sonuc.sozlukler[uc] = veri;
	}

	const sorgulanan = [...(gts ? [gts] : []), ...ozelSonuclar.map(([, v]) => v)];
	const code = sorgulanan.length > 0 && sorgulanan.every((s) => s.durum === "hata") ? 2 : 0;

	if (json) return { code, stdout: JSON.stringify(sonuc, null, 2) };

	const parcalar = [`# TDK: ${inline(kelime)}`];
	const hatalar = [];

	if (gts) {
		if (gts.durum === "bulundu") {
			parcalar.push(`## ${gts.kaynak}\n${gtsBicim(gts.veri)}\n\n[TDK kaynağı](${gts.url})`);
		} else if (gts.durum === "sonuc_yok") {
			if (sozluk === "gts") {
				parcalar.push(`## ${gts.kaynak}\nBu sözlükte sonuç bulunamadı.\n\n[TDK kaynağı](${gts.url})`);
			}
		} else if (sozluk === "gts") {
			parcalar.push(`## ${gts.kaynak}\n${hataMetni(gts)}\n\n[TDK kaynağı](${gts.url})`);
		} else {
			hatalar.push(`${gts.kaynak}: ${hataMetni(gts)}`);
		}
	}

	for (const [uc, s] of ozelSonuclar) {
		if (s.durum === "bulundu") {
			const kayitlar = Array.isArray(s.veri) ? s.veri : [s.veri];
			const govde = tekille(kayitlar.slice(0, 5).map((k) => BICIM[uc](k))).join("\n\n");
			const ek = kayitlar.length > 5 ? `\n\n(${kayitlar.length} sonuçtan ilk 5 tanesi)` : "";
			parcalar.push(`## ${s.kaynak} (${kayitlar.length} sonuç)\n${govde}${ek}`);
		} else if (s.durum === "sonuc_yok") {
			if (sozluk === uc) {
				parcalar.push(`## ${s.kaynak}\nBu sözlükte sonuç bulunamadı.\n\n[TDK kaynağı](${s.url})`);
			}
		} else if (sozluk === uc) {
			parcalar.push(`## ${s.kaynak}\n${hataMetni(s)}\n\n[TDK kaynağı](${s.url})`);
		} else {
			hatalar.push(`${s.kaynak}: ${hataMetni(s)}`);
		}
	}

	if (parcalar.length === 1) {
		if (hatalar.length > 0 && sorgulanan.every((s) => s.durum === "hata")) {
			parcalar.push(hatalar.join("\n"));
		} else {
			parcalar.push("TDK sözlüklerinde sonuç bulunamadı.");
			if (hatalar.length > 0) {
				parcalar.push(`Doğrulanamayan sözlükler:\n${hatalar.map((h) => `- ${h}`).join("\n")}`);
			}
		}
	} else if (hatalar.length > 0) {
		parcalar.push(`Doğrulanamayan sözlükler:\n${hatalar.map((h) => `- ${h}`).join("\n")}`);
	}

	return { code, stdout: parcalar.join("\n\n") };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const r = await run(process.argv.slice(2));
	if (r.stdout) console.log(r.stdout);
	if (r.stderr) console.error(r.stderr);
	process.exitCode = r.code;
}
