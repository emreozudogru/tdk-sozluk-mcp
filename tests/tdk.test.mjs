import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { run } from "../skills/tdk-sozluk/scripts/tdk.mjs";

const reply = data => async () => ({ ok: true, json: async () => data });
const fixture = [{ madde: "elma", anlamlarListe: [{ anlam: "<i>Örnek anlam</i>" }, { anlam: "Örnek anlam" }] }];
const dataOf = result => JSON.parse(result.stdout);
const noFetch = () => assert.fail("Bu seçimde ağ isteği yapılmamalı.");

test("Kişi adı için kodlanmış resmî bağlantı ve tarayıcı durumu", async () => {
	const r = await run(["--sozluk=kisi-ad", "--json", "--", "Göktuğ?"], { fetchImpl: noFetch });
	assert.equal(r.code, 0);
	const { gts, ozel } = dataOf(r);
	assert.equal(gts, null);
	assert.equal(ozel.durum, "tarayici_gerekli");
	assert.equal(ozel.url, "https://ozel.sozluk.gov.tr/kelime/g%C3%B6ktu%C4%9F%3F");
});

test("GTS seçimi tek istek, ham veri ve kaynak", async () => {
	let n = 0;
	const r = await run(["--sozluk=gts", "--json", "elma"], { fetchImpl: async (url, opts) => {
		n++;
		assert.equal(url, "https://sozluk.gov.tr/gts?ara=elma");
		assert.ok(opts.signal instanceof AbortSignal);
		return reply(fixture)();
	} });
	assert.equal(n, 1);
	assert.equal(r.code, 0);
	assert.equal(dataOf(r).ozel, null);
	assert.deepEqual(dataOf(r).gts.veri, fixture);
});

test("Markdown tekrarı göstermez ve özel sözlüğü kontrol edilmiş saymaz", async () => {
	const r = await run(["elma"], { fetchImpl: reply(fixture) });
	assert.equal((r.stdout.match(/Örnek anlam/g) ?? []).length, 1);
	assert.match(r.stdout, /henüz sorgulanmadı/);
});

test("Yalnızca geçerli boş yanıt sonuç yok sayılır", async () => {
	for (const payload of [[], { error: "Sonuç bulunamadı" }]) {
		const r = await run(["--sozluk=gts", "--json", "test"], { fetchImpl: reply(payload) });
		assert.equal(r.code, 0);
		assert.equal(dataOf(r).gts.durum, "sonuc_yok");
	}
});

test("HTTP 403, 404 ve 503 sonuç yok değildir", async () => {
	for (const status of [403, 404, 503]) {
		const r = await run(["--json", "test"], { fetchImpl: async () => ({ok: false, status}) });
		assert.equal(r.code, 2);
		assert.equal(dataOf(r).gts.http, status);
		assert.equal(dataOf(r).gts.durum, "hata");
		assert.equal(dataOf(r).ozel.durum, "tarayici_gerekli");
	}
});

test("Ağ hatasında anlam uydurulmaz", async () => {
	const r = await run(["elma"], { fetchImpl: async () => { throw Error("offline"); } });
	assert.equal(r.code, 2);
	assert.match(r.stdout, /ağ hatası/);
	assert.doesNotMatch(r.stdout, /sonuç bulunamadı/);
});

test("Geçersiz JSON ve beklenmeyen şema hata sayılır", async () => {
	for (const fetchImpl of [
		async () => ({ok: true, json: async () => { throw new SyntaxError(); }}),
		reply({ error: "Temporarily unavailable" }),
		reply({}),
		reply([{ madde: "elma", anlamlarListe: [{ anlam: null }] }]),
	]) {
		const r = await run(["--sozluk=gts", "--json", "elma"], { fetchImpl });
		assert.equal(r.code, 2);
		assert.equal(dataOf(r).gts.neden, "bicim");
	}
});

test("Zaman aşımı ayrı tanınır", async () => {
	const r = await run(["--sozluk=gts", "--json", "elma"], {
		timeoutMs: 5,
		fetchImpl: (_, { signal }) => new Promise((_, reject) => {
			const timer = setTimeout(() => reject(Error("test timeout")), 1000);
			signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
		}),
	});
	assert.equal(r.code, 2);
	assert.equal(dataOf(r).gts.neden, "zaman_asimi");
});

test("Hatalı seçim, fazladan argüman ve boş sorgu reddedilir", async () => {
	for (const args of [[], ["   "], ["--sozluk=", "test"], ["--sozluk=constructor", "test"],
		["--unknown", "test"], ["elma", "sirkesi"], ["a\nb"], ["\ud800"]]) {
		const r = await run(args, { fetchImpl: noFetch });
		assert.equal(r.code, 1);
		assert.equal(r.stdout, undefined);
	}
});

test("Gerçek CLI, ağsız kişi adı modu ve çıkış kodu", () => {
	const cli = fileURLToPath(new URL("../skills/tdk-sozluk/scripts/tdk.mjs", import.meta.url));
	const ok = spawnSync(process.execPath, [cli, "--sozluk=kisi-ad", "--json", "--", "Aksel"], {encoding:"utf8"});
	assert.equal(ok.status, 0, ok.stderr);
	assert.equal(JSON.parse(ok.stdout).ozel.url, "https://ozel.sozluk.gov.tr/kelime/aksel");
	assert.equal(spawnSync(process.execPath, [cli, "--sozluk="], {encoding:"utf8"}).status, 1);
});

test("Eksik örnek/yazar üstverisi geçerli maddeyi veya özgün JSON’u silmez", async () => {
	const kayit = [{ madde: "yüz", kac: "1", anlamlarListe: [
		{ anlam: "Birinci anlam.", ozelliklerListe: [null], orneklerListe: [null, { ornek: "Örnek.", yazar: "?" }] },
		{ anlam: "İkinci anlam.", orneklerListe: "?" },
	], atasozu: { listesiYok: true } }];
	const raw = await run(["--sozluk=gts", "--json", "yüz"], { fetchImpl: reply(kayit) });
	assert.equal(raw.code, 0);
	assert.deepEqual(dataOf(raw).gts.veri, kayit);
	const md = await run(["--sozluk=gts", "yüz"], { fetchImpl: reply(kayit) });
	assert.equal(md.code, 0);
	assert.match(md.stdout, /Birinci anlam\./);
	assert.match(md.stdout, /İkinci anlam\./);
	assert.match(md.stdout, /Örnek: "Örnek\."/);
	assert.doesNotMatch(md.stdout, /null|undefined|\[object Object\]/);
});

test("Aynı yazılıştaki ayrı GTS maddeleri numarasıyla korunur", async () => {
	const kayit = ["1", "2"].map(kac => ({ madde: "yüz", kac, anlamlarListe: [{ anlam: "Ortak metin." }] }));
	const md = await run(["--sozluk=gts", "yüz"], { fetchImpl: reply(kayit) });
	assert.match(md.stdout, /### yüz \(1\)/);
	assert.match(md.stdout, /### yüz \(2\)/);
	assert.equal((md.stdout.match(/Ortak metin/g) ?? []).length, 2);
});

test("Kişi adı bağlantısı doğrudan resmî karta gider ama sonucu doğrulanmış saymaz", async () => {
	const args = ["--sozluk=kisi-ad", "IŞIK"];
	const raw = dataOf(await run(["--json", ...args], { fetchImpl: noFetch }));
	assert.equal(raw.ozel.kart_url, "https://ozel.sozluk.gov.tr/kelime/%C4%B1%C5%9F%C4%B1k#kisi-ad-card");
	assert.equal(raw.ozel.durum, "tarayici_gerekli");
	assert.equal(raw.ozel.url + "#kisi-ad-card", raw.ozel.kart_url);
	const md = await run(args, { fetchImpl: noFetch });
	assert.match(md.stdout, /#kisi-ad-card\)/);
	assert.doesNotMatch(md.stdout, /tarayıcıyla doğrula/);
});
