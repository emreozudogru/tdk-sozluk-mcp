# AGENTS.md

Bu depo Türk Dil Kurumu sözlüklerini sorgulamak için iki şey içerir: bir MCP sunucusu ve
MCP olmadan kullanılabilen bir beceri. Bu dosya, depoyu okuyan bir ajana ne yapacağını söyler.

## Görev: kelime veya isim anlamı sormak

Kullanıcı bir kelimenin, bir kişi adının ya da bir terimin anlamını sorduğunda **hafızandan
cevap verme**; aşağıdaki yollardan biriyle TDK'dan getir.

### Yol 1 — MCP araçları (istemcide MCP desteği varsa)

Bu depo Cloudflare Workers üzerinde dağıtılabilen bir MCP sunucusudur. Dağıtılmışsa uç noktası
`https://<worker>.<hesap>.workers.dev/mcp` olur; araçlar:

- `tdk_gts_ara(kelime)` — Güncel Türkçe Sözlük
- `tdk_ozel_sozluk_ara(kelime, sozluk?, limit?)` — 15 özel sözlük; `sozluk` verilmezse hepsine bakar

MCP destekleniyorsa bunları çağır, aşağıdakilere gerek yok.

### Yol 2 — Betik (Node 18+ ve internet olan her ortamda)

```bash
node skills/tdk-sozluk/scripts/tdk.mjs Aksel
```

- `--sozluk=<uç>` ile tek sözlük: `kisi-ad`, `bilim-sanat`, `ads`, `bati`, `ts`, `ds`,
  `yeni-derleme`, `etms`, `koken-bilgisi`, `osmanlica`, `lehceler`, `ls`, `hts`, `ysk`, `antonym`
- `--json` ham veri verir
- Çıktı Markdown'dır; olduğu gibi kullanıcıya aktarılabilir

### Yol 3 — Doğrudan HTTP (betik çalıştırılamıyorsa)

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

Güncel Türkçe Sözlük başlık istemez: `https://sozluk.gov.tr/gts?ara=KELİME`

Bu başlıklar zorunlu: `Origin`/`Referer`/`Sec-Fetch-*` olmadan API 403 döner
("Bu API yalnızca yetkili web arayüzünden erişilebilir").

## Cevap kuralları

1. **Önce doğru sözlüğü seç.** Kişi adı → `kisi-ad`. Terim → `bilim-sanat`. Ağız → `ds`/`yeni-derleme`.
   Etimoloji → `koken-bilgisi`/`etms`. Atasözü-deyim → `ads`. Osmanlıca → `osmanlica`. Lehçe → `lehceler`/`ls`.
   Tarihî → `hts`. Batı kökenli → `bati`. Zıt anlam → `antonym`. Emin değilsen hepsine bak.
2. **Kaynağı yaz**: hangi sözlük, hangi madde (ör. "Kişi Adları Sözlüğü", "Bilim ve Sanat Terimleri – Ağaçişleri Terimleri Sözlüğü, 1968").
3. **Birden çok sonuç varsa hepsini göster.** Tek sözlüğün sonucunu tek doğru gibi sunma.
4. **HTML temizle**: alanlarda `<i>`, `<b>`, `<br>` olabilir.
5. **Uydurma yok.** Sonuç yoksa "TDK sözlüklerinde kayıtlı değil" de.
6. Cinsiyet alanı `1` kadın, `2` erkek, `3` belirtilmemiş; "Belirtilmemiş"i tahminle doldurma.
   Çıktıda cinsiyet, anlam satırlarının `cins` değerinden türetilir: kadın ve erkek satırları birlikteyse
   **"Kadın ve erkek"** yazar (ör. Aksel), tek satırsa o cinsiyet yazar (ör. Alp → Erkek, Atlas → Kadın).
7. Köken kısaltmalarını aç: **T.** Türkçe, **Ar.** Arapça, **Far.** Farsça, **İbr.** İbranice, **Yun.** Yunanca,
   **Lat.** Latince, **İng.** İngilizce, **Fr.** Fransızca, **Alm.** Almanca, **Moğ.** Moğolca, **Rus.** Rusça.
   Tam liste TDK'nın kendi [Kısaltmalar Dizini](https://tdk.gov.tr/icerik/yazim-kurallari/kisaltmalar-dizini/)
   belgesindedir. Örnek: "Aksel — (T.)" → "Türkçe kökenli".

## Örnek

Kullanıcı: "Aksel isminin anlamı ne?"

```bash
node skills/tdk-sozluk/scripts/tdk.mjs Aksel --sozluk=kisi-ad
```

Cevap:

> **Aksel** — Kişi Adları Sözlüğü: "Sel gibi ak" anlamında kullanılan bir ad. Cinsiyet: Kadın ve erkek.

## Diğer dosyalar

- `skills/tdk-sozluk/SKILL.md` — Agent Skill biçimindeki aynı talimatlar (frontmatter'lı)
- `src/index.ts` — MCP sunucusu (Cloudflare Worker)
- `README.md` — dağıtım ve kullanım
