# tdk-sozluk

Türk Dil Kurumu sözlüklerinde kelime, kişi adı ve terim aramak için bir **Agent Skill**.
Depo, bir ajanın (Claude, Hermes, OpenBot, Mirza, Muse vb.) doğrudan kullanabileceği bir beceri
klasörü ve tek dosyalık bir Node betiği içerir. Kurulum, hesap, API anahtarı veya sunucu dağıtımı
gerekmez.

Tek istisna: Node 18+ ve internete erişen bir ortam (betik `https://sozluk.gov.tr` ve
`https://api.sozluk.gov.tr` adreslerine gider).

## Kurulum

Depoyu klonla ya da beceri klasörünü ajanının beceri dizinine kopyala:

```
skills/tdk-sozluk/
├── SKILL.md              # ad, açıklama, uçlar, yanıt biçimleri, davranış kuralları
└── scripts/tdk.mjs       # Node 18+ ile çalışan tek dosya sorgu betiği
```

Ajanın beceri klasörlerini okumuyorsa, depoyu göster ve kökteki `AGENTS.md` dosyasını okut:
"depodaki `AGENTS.md` dosyasını oku ve talimatlarına uy". `AGENTS.md`, ajanı doğrudan betiğe yönlendirir.

## Kullanım

```bash
node skills/tdk-sozluk/scripts/tdk.mjs Aksel            # isim: anlam + cinsiyet
node skills/tdk-sozluk/scripts/tdk.mjs göz              # tüm sözlüklerde kelime
node skills/tdk-sozluk/scripts/tdk.mjs aksak --sozluk=koken-bilgisi
node skills/tdk-sozluk/scripts/tdk.mjs Aksel --json     # ham veri
node skills/tdk-sozluk/scripts/tdk.mjs göz --sozluk=bilim-sanat
```

- `--sozluk=<uç>` tek bir sözlüğe bakar. Uçlar: `kisi-ad`, `bilim-sanat`, `ads`, `bati`, `ts`, `ds`,
  `yeni-derleme`, `etms`, `koken-bilgisi`, `osmanlica`, `lehceler`, `ls`, `hts`, `ysk`, `antonym`.
  Verilmezse hepsine ve Güncel Türkçe Sözlük'e bakar.
- `--json` ham JSON döndürür; varsayılan çıktı Markdown'dır.
- Çıktı, ajanın kullanıcıya olduğu gibi aktarabileceği biçimdedir: aynı sözlükte birebir tekrarlanan
  anlam satırları tekilleştirilir, dengesiz tırnak gibi açık veri bozuklukları temizlenir.

Örnek çıktı (`Aksel`):

```
## Kişi Adları (1 sonuç)
**Aksel** — Cinsiyet: Kadın ve erkek
(T.) Sel gibi ak anlamında kullanılan bir ad.
```

## Neleri arar

- **Güncel Türkçe Sözlük** — `https://sozluk.gov.tr/gts?ara=KELİME` (herkese açık, başlık istemez)
- **Özel Amaçlı Sözlükler** — `https://api.sozluk.gov.tr/<uç>?ara=KELİME&searchType=web`
  (Kişi Adları, Bilim ve Sanat Terimleri, Atasözleri ve Deyimler, Batı Kökenli Kelimeler, Tarama,
  Derleme, Yeni Derleme, Eren Etimoloji, Köken Bilgisi, Osmanlı Türkçesi, Karşılaştırmalı Lehçeler,
  TDK Lehçe ve Tarihî Sözlükler, Yabancı Sözcükler Kılavuzu, Zıt Anlamlılar)

`ozel.sozluk.gov.tr` sayfası arama yaparken bu uçlara istek atar; uçlar tarayıcı dışından çağrıldığında
403 döner. Betik, çalışan tarayıcı başlık kümesini (`Origin`, `Referer`, `Sec-Fetch-*`, masaüstü Chrome
User-Agent) gönderir. Bu başlık kümesi `.github/workflows/check-api.yml` ile GitHub Actions'ta
doğrulanır ve her push'ta `Aksel`, `Göktuğ`, `Alp`, `Atlas` sorgularıyla betiğin çıktısı kontrol edilir.

## Cevap kuralları (ajan için kısa özet)

1. Kişi adı → `kisi-ad`; terim → `bilim-sanat`; ağız → `ds`/`yeni-derleme`; etimoloji →
   `koken-bilgisi`/`etms`; atasözü-deyim → `ads`; Osmanlıca → `osmanlica`; lehçe → `lehceler`/`ls`;
   tarihî → `hts`; Batı kökenli → `bati`; zıt anlam → `antonym`. Emin değilsen hepsine bak.
2. Anlamı kaynağıyla ver ("Kişi Adları Sözlüğü", "Bilim ve Sanat Terimleri – Ağaçişleri Terimleri
   Sözlüğü, 1968" gibi).
3. Birden çok sözlükte sonuç varsa hepsini ayrı başlıkla göster.
4. Sonuç yoksa "TDK sözlüklerinde kayıtlı değil" de; anlam uydurma.

Ayrıntılı kurallar, uçların alan adları ve köken kısaltmaları (`T.` Türkçe, `Ar.` Arapça,
`Far.` Farsça...) `skills/tdk-sozluk/SKILL.md` ve `AGENTS.md` dosyalarında.

## Depoda başka ne var

- `src/index.ts`, `wrangler.jsonc`, `package.json`, `tsconfig.json`, `worker-configuration.d.ts` —
  aynı sorguları MCP aracı olarak sunan, Cloudflare Workers'a dağıtılabilen **isteğe bağlı** bir
  sunucu taslağı. Dağıtılmamıştır ve bu deponun çalışan ürünü değildir; birincil yol beceridir.
  Kullanmak isterseniz `npm install && npx wrangler deploy` ile kendiniz yayına almanız gerekir.
- `.github/workflows/check-api.yml` — TDK uçlarının erişim davranışını ve betiğin çıktısını
  GitHub Actions'ta sınayan iş akışı.
- `.github/workflows/deploy.yml` — Worker için isteğe bağlı dağıtım iş akışı; Cloudflare secret'ları
  yoksa dağıtım adımını atlar.

## Notlar

- Üyelik ya da API anahtarı yok. `api.sozluk.gov.tr` resmî, belgelenmiş bir TDK API'si değil,
  `ozel.sozluk.gov.tr` sayfasının kullandığı iç uçtur; TDK değiştirirse bakım gerekebilir.
- TDK verilerinin hakları Türk Dil Kurumu'na aittir; bu depo yalnızca herkese açık sayfanın
  kullandığı uçları sarmalar.
