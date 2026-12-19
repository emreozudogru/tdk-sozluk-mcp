#!/usr/bin/env node
import { pathToFileURL } from "node:url";

const SOZLUKLER = {
	gts: "Güncel Türkçe Sözlük",
	tumu: "Tüm sözlükler",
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

const GTS_SITE = "https://sozluk.gov.tr/";
const OZEL_SITE = "https://ozel.sozluk.gov.tr/";
const TIMEOUT_MS = 8000;

function strip(value) {
	if (typeof value !== "string") return "";
	return value
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<[^>]+>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&amp;/g, "&")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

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

// İsteğe bağlı örnek/yazar listesi eksik olsa bile doğrulanmış anlamı kaybetme.
const liste = value => Array.isArray(value) ? value : [];

function gtsBicim(maddeler) {
	const bloklar = maddeler.map(m => {
		const anlamSatirlari = m.anlamlarListe.map(a => {
			const ozellik = liste(a.ozelliklerListe).map(o => strip(o?.kisa_adi)).filter(Boolean).join(", ");
			const ornek = liste(a.orneklerListe).flatMap(o => {
				const metin = strip(o?.ornek);
				if (!metin) return [];
				const yazar = liste(o.yazar).map(y => strip(y?.kisa_adi)).filter(Boolean).join(", ");
				return [`  - Örnek: "${metin}"${yazar ? ` (${yazar})` : ""}`];
			}).join("\n");
			return `${ozellik ? `(${ozellik}) ` : ""}${strip(a.anlam)}${ornek ? `\n${ornek}` : ""}`;
		});
		const anlamlar = tekille(anlamSatirlari).map((s, i) => `${i + 1}. ${s}`);
		// GTS'nin "kac" alanı aynı yazılışa sahip ayrı maddeleri ayırır; 0 tek maddedir.
		const sira = /^\d+$/.test(String(m.kac)) && Number(m.kac) > 0 ? ` (${m.kac})` : "";
		const baslik = `### ${[strip(m.lisan), strip(m.madde)].filter(Boolean).join(" ")}${sira}`;
		const satirlar = [baslik, anlamlar.join("\n")];
		if (strip(m.birlesikler)) satirlar.push(`Birleşikler: ${strip(m.birlesikler)}`);
		const deyimler = liste(m.atasozu).map(a => strip(a?.madde)).filter(Boolean);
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
			sozluk = arg.slice("--sozluk=".length);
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

function ozelSayfa(kelime, sozluk) {
	const url = /^\.{1,2}$/.test(kelime) ? OZEL_SITE : OZEL_SITE + "kelime/" + encodeURIComponent(kelime.toLocaleLowerCase("tr").normalize("NFC"));
	return {
		durum: "tarayici_gerekli",
		kaynak: sozluk === "tumu" ? "TDK Özel Amaçlı Sözlükler" : SOZLUKLER[sozluk],
		url,
		...(sozluk === "kisi-ad" && url !== OZEL_SITE ? { kart_url: url + "#kisi-ad-card" } : {}),
	};
}

function isGtsHit(m) {
	return m && typeof m.madde === "string" && m.madde.trim() &&
		Array.isArray(m.anlamlarListe) && m.anlamlarListe.length > 0 &&
		m.anlamlarListe.every(a => a && strip(a.anlam));
}

async function gtsSorgula(kelime, fetchImpl, timeoutMs) {
	const kaynak = SOZLUKLER.gts;
	const url = GTS_SITE + "gts?ara=" + encodeURIComponent(kelime).replace(/[()]/g, c => c === "(" ? "%28" : "%29");
	const signal = AbortSignal.timeout(timeoutMs);
	try {
		const res = await fetchImpl(url, { headers: { Accept: "application/json" }, signal });
		// Bir HTTP hatası, sözlük maddesinin bulunmadığının kanıtı değildir.
		if (!res.ok) return { durum: "hata", kaynak, url, neden: "http", http: res.status };
		let veri;
		try { veri = await res.json(); }
		catch { return { durum: "hata", kaynak, url, neden: signal.aborted ? "zaman_asimi" : "bicim" }; }
		if ((Array.isArray(veri) && veri.length === 0) ||
			(veri && !Array.isArray(veri) && veri.error === "Sonuç bulunamadı")) {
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

const inline = s => s.replace(/[\\`*_{}\[\]<>()#|]/gu, "\\$&");

export async function run(args, { fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
	let istek;
	try { istek = parseArgs(args); }
	catch (e) { return { code: 1, stderr: e.message + "\nKullanım: node tdk.mjs [--sozluk=uç] [--json] KELİME" }; }
	const { kelime, sozluk, json } = istek;
	const sonuc = { kelime, sozluk, gts: null, ozel: null };
	if (sozluk !== "gts") sonuc.ozel = ozelSayfa(kelime, sozluk);
	if (sozluk === "gts" || sozluk === "tumu") {
		sonuc.gts = await gtsSorgula(kelime, fetchImpl, timeoutMs);
	}
	const code = sonuc.gts?.durum === "hata" ? 2 : 0;
	if (json) return { code, stdout: JSON.stringify(sonuc, null, 2) };

	const parcalar = ["# TDK: " + inline(kelime)];
	if (sonuc.gts) {
		const { durum, kaynak, url, neden, http } = sonuc.gts;
		const ozet = durum === "bulundu" ? gtsBicim(sonuc.gts.veri) : durum === "sonuc_yok"
			? "Bu sözlükte sonuç bulunamadı."
			: "Sorgu doğrulanamadı (" + ({
				http: "HTTP " + http, zaman_asimi: "zaman aşımı", ag: "ağ hatası", bicim: "beklenmeyen yanıt",
			}[neden]) + ").";
		parcalar.push("## " + kaynak + "\n" + ozet + "\n\n[TDK kaynağı](" + url + ")");
	}
	if (sonuc.ozel) {
		const { kaynak, url, kart_url } = sonuc.ozel;
		parcalar.push("## " + kaynak + "\nBu kaynak henüz sorgulanmadı. Sonucu [resmî TDK sayfasında](" +
			(kart_url ?? url).replace(/[()]/g, c => c === "(" ? "%28" : "%29") + ") tarayıcıyla doğrula.");
	}
	return { code, stdout: parcalar.join("\n\n") };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const r = await run(process.argv.slice(2));
	if (r.stdout) console.log(r.stdout);
	if (r.stderr) console.error(r.stderr);
	process.exitCode = r.code;
}
