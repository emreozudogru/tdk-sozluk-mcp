---
name: tdk-sozluk
description: Türk Dil Kurumu sözlüklerinde kelime, isim ve terim anlamı arar (ozel.sozluk.gov.tr özel sözlükleri + Güncel Türkçe Sözlük). Bir kişi adının anlamı, bir kelimenin anlamı/kökeni/hangi sözlükte geçtiği, atasözü-deyim, yöresel ağız, Osmanlıca veya lehçe karşılığı sorulduğunda kullan.
compatibility: Node 18+ veya curl ile internete erişim gerekir.
metadata:
  author: emreozudogru
  version: "1.0"
---

# TDK Sözlük

Türk Dil Kurumu'nun sözlüklerinde arama yapar. İki kaynak:

- **Güncel Türkçe Sözlük** — `https://sozluk.gov.tr/gts?ara=KELİME` (herkese açık, başlık istemez)
- **Özel Amaçlı Sözlükler** — `https://api.sozluk.gov.tr/<uç>?ara=KELİME&searchType=web`
  (Kişi Adları, Bilim ve Sanat Terimleri, Atasözleri ve Deyimler, Batı Kökenli Kelimeler, Tarama, Derleme,
  Yeni Derleme, Eren Etimoloji, Köken Bilgisi, Osmanlı Türkçesi, Karşılaştırmalı Lehçeler, TDK Lehçe ve
  Tarihî Sözlükler, Yabancı Sözcükler Kılavuzu, Zıt Anlamlılar)

## Önce şunu yap: isim mi, kelime mi?

- Kişi adı soruluyorsa ("Aksel ne demek", "bu ismin anlamı ne") → `kisi-ad` ucu. Cinsiyet ve anlam döner.
- Sıradan bir kelimeyse → Güncel Türkçe Sözlük (`gts`); ağız/etimoloji/terim soruluyorsa ilgili özel sözlük.

## Kullanım

**1) Bu becerideki betik (birincil yol, Node 18+ ve ağ erişimi olan her yerde).**

```bash
node scripts/tdk.mjs -- Aksel                          # isim + tüm sözlükler
node scripts/tdk.mjs --sozluk=kisi-ad -- Aksel         # yalnızca Kişi Adları
node scripts/tdk.mjs --sozluk=gts -- göz               # yalnızca Güncel Türkçe Sözlük
node scripts/tdk.mjs --sozluk=bilim-sanat -- göz       # belirli bir özel sözlük
node scripts/tdk.mjs --json -- aksak                   # ham veri
```

Betik aynı dizindedir (`scripts/tdk.mjs`); çıktı Markdown'dır, `--json` ham veriyi verir.
Depo kökünden çalıştırılacaksa yol `node skills/tdk-sozluk/scripts/tdk.mjs` olur.

**2) Doğrudan HTTP (betik çalıştırılamıyorsa).** `curl` ile:
```bash
curl -sS "https://api.sozluk.gov.tr/kisi-ad?ara=Aksel&searchType=web" \
  -H "Accept: */*" \
  -H "Accept-Language: tr-TR,tr;q=0.9" \
  -H "Origin: https://ozel.sozluk.gov.tr" \
  -H "Referer: https://ozel.sozluk.gov.tr/" \
  -H "Sec-Fetch-Dest: empty" \
  -H "Sec-Fetch-Mode: cors" \
  -H "Sec-Fetch-Site: cross-site" \
  -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
```

Önemli: `Origin`, `Referer` ve `Sec-Fetch-*` başlıkları olmadan bu API **403** döner
("Bu API yalnızca yetkili web arayüzünden erişilebilir").

## Yanıt biçimleri

| Uç | Alanlar |
| --- | --- |
| `gts` | `madde`, `kac`, `lisan`, `anlamlarListe[].anlam`, `ozelliklerListe`, `orneklerListe`, `birlesikler`, `atasozu` |
| `kisi-ad` | `ad`, `anlamlar[].cins` (1 kadın, 2 erkek; çıktıda ikisi birlikteyse "Kadın ve erkek"), `cins` (üst alan; çok cinsli adda 3 = belirtilmemiş), `anlamlar[].anlam`, `anlamlar[].koken` (köken dili: **T.** = Türkçe, **Ar.** = Arapça, **Far.** = Farsça vb.) |
| `bilim-sanat` | `sozcuk`, `anlam`, `sozluk_ad`, `ingiliz`/`fransiz`/`alman`/`latin`, `yaytar` |
| `ads` | `sozum`, `anlami`, `turu2` (Atasözü/Deyim) |
| `bati` | `sozcuk`, `kistdil`, `dilacik`, `anlam` |
| `ts`, `ds`, `yeni-derleme` | `kelime`/`madde`/`madde_basi`, `anlam`, `cilt`, `sehir`, `derleme_yeri` |
| `koken-bilgisi` | `word`, `meaning`, `etimology` (HTML) |
| `lehceler` | `asil`, `turkce`, `azerice1…`, `kazakca1…`, `tatarca1…` vb. |
| `ls`, `hts` | `madde`, `anlam`, `sozluk_ad`, `year` |
| `ysk` | `kelime`, `koken`, `karsilik`, `anlam` |
| `antonym` | `madde`, `zitAnlamlar[]` |

Alanlardaki HTML (`<i>`, `<b>`, `<br>`) temizlenmeli. Geçerli boş sonuç `[]` (veya GTS'de `{ error: "Sonuç bulunamadı" }`) olarak döner; HTTP hataları, ağ hataları ve beklenmeyen yanıtlar `hata` olarak ayrı tutulur.

### Köken kısaltmaları

TDK'nın kendi listesi `https://tdk.gov.tr/icerik/yazim-kurallari/kisaltmalar-dizini/` sayfasındaki
`Kısaltmalar_Dizini.pdf` dosyasındadır (2019). Sözlük yanıtlarında geçen başlıca kısaltmalar:

| Kısaltma | Anlamı | | Kısaltma | Anlamı |
| --- | --- | --- | --- | --- |
| T. | Türkçe | | İng. | İngilizce |
| Ar. | Arapça | | Alm. | Almanca |
| Far. | Farsça | | Fr. | Fransızca |
| İbr. | İbranice | | Yun. | Yunanca |
| Lat. | Latince | | Moğ. | Moğolca |
| Rus. | Rusça | | İsp. | İspanyolca |

`bk.` = bakınız (başka maddeye gönderir, ör. Mehmet → "bk. Muhammet").

## Yanıtlarken

- Anlamı **kaynağıyla** ver: hangi sözlük, hangi madde.
- Birden çok sözlükte sonuç varsa hepsini ayrı başlıkla göster; tek sözlük sonucunu diğerleri varken
  tek doğru gibi sunma.
- Kişi adlarında cinsiyet anlam satırlarından türetilir; kadın ve erkek satırları birlikteyse "Kadın ve
  erkek" yazılır, uydurma yapılmaz. Yalnızca hiçbir satırda bilgi yoksa "Belirtilmemiş" görünür.
- Geçerli boş sonuç yoksa "TDK sözlüklerinde kayıtlı değil" de; erişim/ağ hatasını "kayıtlı değil" diye sunma ve anlam uydurma.
