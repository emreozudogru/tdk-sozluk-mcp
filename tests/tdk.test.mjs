import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { run } from "../skills/tdk-sozluk/scripts/tdk.mjs";

const reply = (data) => async () => ({ ok: true, json: async () => data });
const fixture = [{ madde: "elma", anlamlarListe: [{ anlam: "<i>Örnek anlam</i>" }, { anlam: "Örnek anlam" }] }];
const dataOf = (result) => JSON.parse(result.stdout);
const noFetch = () => assert.fail("Bu seçimde ağ isteği yapılmamalı.");

const akselFixture = [
	{
		ad: "Aksel",
		cins: "3",
		anlamlar: [
			{ cins: "1", koken: "T.", anlam: '"Sel gibi ak" anlamında kullanılan bir ad.' },
			{ cins: "2", koken: "T.", anlam: 'Sel gibi ak" anlamında kullanılan bir ad.' },
		],
	},
];

test("Kişi adı sorgusu tarayıcı başlıklarıyla yapılır, cinsiyet ve anlam döndürür", async () => {
	let captured;
	const r = await run(["--sozluk=kisi-ad", "--", "Aksel"], {
		fetchImpl: async (url, opts) => {
			captured = { url, opts };
			return reply(akselFixture)();
		},
	});
	assert.equal(r.code, 0);
	assert.equal(captured.url, "https://api.sozluk.gov.tr/kisi-ad?ara=Aksel&searchType=web");
	assert.equal(captured.opts.headers.Origin, "https://ozel.sozluk.gov.tr");
	assert.equal(captured.opts.headers.Referer, "https://ozel.sozluk.gov.tr/");
	assert.equal(captured.opts.headers["Sec-Fetch-Mode"], "cors");
	assert.ok(captured.opts.signal instanceof AbortSignal);
	assert.match(r.stdout, /\*\*Aksel\*\* — Cinsiyet: Kadın ve erkek/);
	assert.match(r.stdout, /\(T\.\)/);
	assert.match(r.stdout, /Sel gibi ak/);
});

test("Kişi adı çıktısında tekrarlanan satır ve dengesiz tırnak temizlenir, ham JSON korunur", async () => {
	const rawData = [
		{
			ad: "Aksel",
			cins: "3",
			anlamlar: [
				{ cins: "1", koken: "T.", anlam: 'Sel gibi ak" anlamında kullanılan bir ad.' },
				{ cins: "2", koken: "T.", anlam: 'Sel gibi ak" anlamında kullanılan bir ad.' },
			],
		},
	];
	const md = await run(["--sozluk=kisi-ad", "Aksel"], { fetchImpl: reply(rawData) });
	assert.equal((md.stdout.match(/Sel gibi ak/g) ?? []).length, 1);
	assert.doesNotMatch(md.stdout, /ak"/);
	assert.match(md.stdout, /Kadın ve erkek/);

	const raw = await run(["--sozluk=kisi-ad", "--json", "Aksel"], { fetchImpl: reply(rawData) });
	assert.equal(raw.code, 0);
	const parsed = dataOf(raw);
	assert.equal(parsed.gts, null);
	assert.equal(parsed.sozlukler["kisi-ad"].durum, "bulundu");
	assert.deepEqual(parsed.sozlukler["kisi-ad"].veri, rawData);
});

test("Kişi adı tek cinsiyet satırlarını doğru etiketler ve üst alana düşer", async () => {
	for (const [ad, cins, satirCins, beklenen] of [
		["Alp", "2", "2", "Erkek"],
		["Atlas", "1", "1", "Kadın"],
		["Belirsiz", "3", "3", "Belirtilmemiş"],
	]) {
		const veri = [{ ad, cins, anlamlar: [{ cins: satirCins, anlam: "Örnek." }] }];
		const md = await run(["--sozluk=kisi-ad", ad], { fetchImpl: reply(veri) });
		assert.match(md.stdout, new RegExp(`Cinsiyet: ${beklenen}`));
	}
});

test("GTS seçimi tek istek, ham veri ve kaynak", async () => {
	let n = 0;
	const r = await run(["--sozluk=gts", "--json", "elma"], {
		fetchImpl: async (url, opts) => {
			n++;
			assert.equal(url, "https://sozluk.gov.tr/gts?ara=elma");
			assert.ok(opts.signal instanceof AbortSignal);
			return reply(fixture)();
		},
	});
	assert.equal(n, 1);
	assert.equal(r.code, 0);
	assert.deepEqual(dataOf(r).sozlukler, {});
	assert.deepEqual(dataOf(r).gts.veri, fixture);
});

test("Markdown tekrarı göstermez ve tüm sözlükleri birlikte sorgular", async () => {
	const r = await run(["elma"], {
		fetchImpl: async (url) => {
			if (url.startsWith("https://sozluk.gov.tr/gts")) return reply(fixture)();
			if (url.includes("/kisi-ad?")) return reply(akselFixture)();
			return reply([])();
		},
	});
	assert.equal(r.code, 0);
	assert.equal((r.stdout.match(/Örnek anlam/g) ?? []).length, 1);
	assert.match(r.stdout, /## Kişi Adları \(1 sonuç\)/);
});

test("Yalnızca geçerli boş yanıt sonuç yok sayılır", async () => {
	for (const payload of [[], { error: "Sonuç bulunamadı" }]) {
		const r = await run(["--sozluk=gts", "--json", "test"], { fetchImpl: reply(payload) });
		assert.equal(r.code, 0);
		assert.equal(dataOf(r).gts.durum, "sonuc_yok");

		const o = await run(["--sozluk=kisi-ad", "--json", "test"], { fetchImpl: reply(payload) });
		assert.equal(o.code, 0);
		assert.equal(dataOf(o).sozlukler["kisi-ad"].durum, "sonuc_yok");
	}
});

test("HTTP 403, 404 ve 503 sonuç yok değildir", async () => {
	for (const status of [403, 404, 503]) {
		const r = await run(["--json", "test"], { fetchImpl: async () => ({ ok: false, status }) });
		assert.equal(r.code, 2);
		assert.equal(dataOf(r).gts.http, status);
		assert.equal(dataOf(r).gts.durum, "hata");
		assert.equal(dataOf(r).sozlukler["kisi-ad"].durum, "hata");
		assert.equal(dataOf(r).sozlukler["kisi-ad"].http, status);
	}
});

test("Kısmi hata başarılı sözlük sonuçlarını gizlemez", async () => {
	const r = await run(["--json", "elma"], {
		fetchImpl: async (url) => {
			if (url.startsWith("https://sozluk.gov.tr/gts")) return reply(fixture)();
			return { ok: false, status: 503 };
		},
	});
	assert.equal(r.code, 0);
	assert.equal(dataOf(r).gts.durum, "bulundu");
	assert.equal(dataOf(r).sozlukler["kisi-ad"].durum, "hata");
});

test("Ağ hatasında anlam uydurulmaz", async () => {
	const r = await run(["elma"], {
		fetchImpl: async () => {
			throw Error("offline");
		},
	});
	assert.equal(r.code, 2);
	assert.match(r.stdout, /ağ hatası/);
	assert.doesNotMatch(r.stdout, /sonuç bulunamadı/);
});

test("Geçersiz JSON ve beklenmeyen şema hata sayılır", async () => {
	for (const fetchImpl of [
		async () => ({ ok: true, json: async () => { throw new SyntaxError(); } }),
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
		fetchImpl: (_, { signal }) =>
			new Promise((_, reject) => {
				const timer = setTimeout(() => reject(Error("test timeout")), 1000);
				signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
			}),
	});
	assert.equal(r.code, 2);
	assert.equal(dataOf(r).gts.neden, "zaman_asimi");
});

test("Hatalı seçim, fazladan argüman ve boş sorgu reddedilir", async () => {
	for (const args of [
		[],
		["   "],
		["--sozluk=", "test"],
		["--sozluk=constructor", "test"],
		["--unknown", "test"],
		["elma", "sirkesi"],
		["a\nb"],
		["\ud800"],
	]) {
		const r = await run(args, { fetchImpl: noFetch });
		assert.equal(r.code, 1);
		assert.equal(r.stdout, undefined);
	}
});

test("Gerçek CLI hatalı argümanda çıkış kodu 1 verir", () => {
	const cli = fileURLToPath(new URL("../skills/tdk-sozluk/scripts/tdk.mjs", import.meta.url));
	assert.equal(spawnSync(process.execPath, [cli, "--sozluk="], { encoding: "utf8" }).status, 1);
});

test("Eksik örnek/yazar üstverisi geçerli maddeyi veya özgün JSON’u silmez", async () => {
	const kayit = [
		{
			madde: "yüz",
			kac: "1",
			anlamlarListe: [
				{ anlam: "Birinci anlam.", ozelliklerListe: [null], orneklerListe: [null, { ornek: "Örnek.", yazar: "?" }] },
				{ anlam: "İkinci anlam.", orneklerListe: "?" },
			],
			atasozu: { listesiYok: true },
		},
	];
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
	const kayit = ["1", "2"].map((kac) => ({ madde: "yüz", kac, anlamlarListe: [{ anlam: "Ortak metin." }] }));
	const md = await run(["--sozluk=gts", "yüz"], { fetchImpl: reply(kayit) });
	assert.match(md.stdout, /### yüz \(1\)/);
	assert.match(md.stdout, /### yüz \(2\)/);
	assert.equal((md.stdout.match(/Ortak metin/g) ?? []).length, 2);
});
