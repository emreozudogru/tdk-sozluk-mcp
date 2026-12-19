# tdk-sozluk-mcp

Türk Dil Kurumu sözlükleri için uzak (remote) bir MCP sunucusu. Cloudflare Workers üzerinde çalışır ve iki araç sunar:

- `tdk_gts_ara` — Güncel Türkçe Sözlük'te (sozluk.gov.tr/gts) kelime arar: anlamlar, özellik etiketleri, örnek cümleler, birleşik kelimeler, ilgili atasözü/deyimler.
- `tdk_ozel_sozluk_ara` — Özel Amaçlı Sözlükler'de (ozel.sozluk.gov.tr) kelime arar: Kişi Adları, Bilim ve Sanat Terimleri, Atasözleri ve Deyimler, Batı Kökenli Kelimeler, Tarama, Derleme, Yeni Derleme, Eren Etimoloji, Köken Bilgisi, Osmanlı Türkçesi, Karşılaştırmalı Lehçeler, TDK Lehçe ve Tarihî Sözlükler, Yabancı Sözcükler Kılavuzu, Zıt Anlamlılar. Tek bir sözlük seçilebilir ya da hepsine bakılır.

## Nasıl çalışır

`ozel.sozluk.gov.tr` sayfası arama yaparken `https://api.sozluk.gov.tr/<uç>?ara=KELİME&searchType=web` uçlarına istek atar. Bu uçlar yalnızca `Origin`/`Referer` ile çağrıldığında yine 403 döner; tam tarayıcı başlık kümesi (`Sec-Fetch-*` ve masaüstü Chrome UA) gönderildiğinde JSON döner. Bu sunucu söz konusu uçlara o başlıklarla gider. Resmî, belgelenmiş bir TDK API'si değildir; TDK sayfayı değiştirirse uçlar da değişebilir.

## Beceri (Agent Skill) — MCP olmadan kullanım

MCP desteklemeyen ajanlar için depo bir [Agent Skill](https://agentskills.io/specification) ve
kök dizinde bir `AGENTS.md` de içerir:

```
AGENTS.md                 # depoyu okuyan ajana: hangi yolu kullan, nasıl cevap ver
skills/tdk-sozluk/
├── SKILL.md              # ad, açıklama, uçlar, yanıt biçimleri, davranış kuralları
└── scripts/tdk.mjs       # Node 18+ ile çalışan tek dosya sorgu betiği
```

- Beceri, MCP sunucusu dağıtılmamış olsa da çalışır: betik doğrudan TDK uçlarına gider.
- MCP dağıtılmışsa `SKILL.md` ajanı önce MCP araçlarını kullanmaya yönlendirir.
- `AGENTS.md`, Hermes / OpenBot / Mirza / Muse gibi "depoyu göster, ne yapacağını oku" mantığıyla
  çalışan ajanlar içindir: depoyu gösterdiğinde bu dosyayı okur ve isim/kelime anlamı sorusunda
  betiği ya da doğrudan HTTP'yi kullanır. Hiçbir kurulum gerekmez.

```bash
node skills/tdk-sozluk/scripts/tdk.mjs Aksel            # ismin anlamı + cinsiyeti
node skills/tdk-sozluk/scripts/tdk.mjs göz              # tüm sözlüklerde kelime
node skills/tdk-sozluk/scripts/tdk.mjs aksak --sozluk=koken-bilgisi
node skills/tdk-sozluk/scripts/tdk.mjs Aksel --json     # ham veri
```

## Dağıtım (Cloudflare Workers)

1. Ücretsiz bir Cloudflare hesabı aç.
2. Depoyu GitHub'a it (bu depo zaten `emreozudogru/tdk-sozluk-mcp` altında olabilir; değilse `git push`).
3. GitHub deposunda **Settings → Secrets and variables → Actions** altına iki secret ekle:
   - `CLOUDFLARE_API_TOKEN` — Cloudflare panelinde **My Profile → API Tokens → Create Token → "Edit Cloudflare Workers"** şablonuyla oluştur.
   - `CLOUDFLARE_ACCOUNT_ID` — Cloudflare panelinde **Workers & Pages** sayfasının sağ tarafındaki Account ID.
4. `main` dalına bir push yap. `.github/workflows/deploy.yml` tip denetimini çalıştırır ve `wrangler deploy` ile yayına alır. Ya da depoda **Actions → Cloudflare Workers'a dağıt → Run workflow** ile elle başlat.

Yayın adresi şu biçimde olur: `https://tdk-sozluk-mcp.<hesap-adı>.workers.dev/mcp`

İsteğe bağlı olarak elle dağıtım:

```bash
npm install
npx wrangler login
npm run deploy
```

## FreeMilk'e (veya başka bir MCP istemcisine) ekleme

- FreeMilk: **Integrations → Add MCP Server…** → adres olarak `https://tdk-sozluk-mcp.<hesap-adı>.workers.dev/mcp` gir. API anahtarı gerekmez.
- Claude Desktop / Cursor gibi yerel istemciler için:

```json
{
  "mcpServers": {
    "tdk-sozluk": {
      "command": "npx",
      "args": ["mcp-remote", "https://tdk-sozluk-mcp.<hesap-adı>.workers.dev/mcp"]
    }
  }
}
```

## Hızlı deneme

Tarayıcıdan:

- `https://tdk-sozluk-mcp.<hesap-adı>.workers.dev/` — kısa bilgi
- `https://tdk-sozluk-mcp.<hesap-adı>.workers.dev/ara?kelime=Aksel&sozluk=kisi-ad` — ham JSON
- `sozluk=all` tüm özel sözlükler, `sozluk=gts` Güncel Türkçe Sözlük

MCP el sıkışması olmadan araç çağırmak için:

```bash
curl -sS https://tdk-sozluk-mcp.<hesap-adı>.workers.dev/mcp \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"tdk_ozel_sozluk_ara","arguments":{"kelime":"Aksel","sozluk":"kisi-ad"}}}'
```

## API erişim kontrolü

`.github/workflows/check-api.yml` iş akışı GitHub Actions'tan beş istek atar ve Actions sekmesinde sonucu gösterir: başlıksız istek 403, `Origin`+`Referer`+mobil UA 403, tam tarayıcı başlıkları (`Sec-Fetch-*` dahil, masaüstü Chrome UA) 200, sayfa çerezleriyle istek 403, doğrudan `sozluk.gov.tr/gts` 200. Yani özel sözlük API'si tarayıcı benzeri başlık kümesini istiyor; sunucudaki `ozelSorgula` bu çalışan kümeyi gönderir. Eller serbest olsun diye kullanıcı sayfası gibi görünen bir başlık taklidi yapıyoruz; TDK bu uçları kapatırsa araç "TDK API ... 403 döndürdü" mesajı verir.

## Geliştirme

```bash
npm install
npm run dev          # wrangler dev, http://localhost:8787/mcp
npm run type-check
```

Kaynak tek dosyadadır: `src/index.ts`. Sözlük uçları ve biçimlendiriciler dosyanın başındaki `OZEL_SOZLUKLER` ve `BICIMLENDIRICILER` tablolarında durur; yeni bir uç eklemek için bu iki tabloya satır eklemek yeterlidir.

## Notlar

- Üyelik ya da API anahtarı yok. `api.sozluk.gov.tr` resmî bir API değil, sayfanın iç ucudur; TDK değiştirirse bakım gerekebilir.
- TDK verilerinin hakları Türk Dil Kurumu'na aittir; bu sunucu yalnızca herkese açık sayfanın kullandığı uçları sarmalar.
