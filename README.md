# tdk-sozluk

Türk Dil Kurumu sözlükleri için **ajan becerisi**. Kurulacak parça [`skills/tdk-sozluk/`](skills/tdk-sozluk/); MCP, hesap, API anahtarı ve sunucu dağıtımı gerekmez.

## Kurulum

`skills/tdk-sozluk/` klasörünü, içeriğini koruyarak ajanın beceri dizinine kopyala ve gerekiyorsa becerileri yenile. Ajan beceri klasörlerini desteklemiyorsa, [SKILL.md](skills/tdk-sozluk/SKILL.md) dosyasını iş akışı olarak kullan. Doğrudan GTS sorgusu için Node 18+ gerekir; varsayılan akış tarayıcı açmaz.

- **Kişi adları ve diğer özel sözlükler:** Doğrudan erişim doğrulanmadığı için ajan varsayılan olarak yalnızca [Aksel gibi resmî bir kart bağlantısı](https://ozel.sozluk.gov.tr/kelime/aksel#kisi-ad-card) verir ve sonucu doğrulayamadığını söyler. Tarayıcı ancak kullanıcı isterse kullanılır.
- **Güncel Türkçe Sözlük:** Betik sorguyu doğrudan yapar ve anlamları kaynak bağlantısıyla döndürür. İstek 8 saniyede zaman aşımına uğrar.

```bash
node skills/tdk-sozluk/scripts/tdk.mjs --sozluk=gts -- "elma"
node skills/tdk-sozluk/scripts/tdk.mjs --sozluk=kisi-ad -- "Aksel"
node skills/tdk-sozluk/scripts/tdk.mjs --sozluk=bilim-sanat --json -- "göz"
```

`--sozluk=gts` yalnızca Güncel Türkçe Sözlük'e gider. Özel sözlük seçimi tek başına bağlantı üretir ve ağ isteği yapmaz. Seçim yoksa veya `--sozluk=tumu` ise betik GTS'yi sorgular ve özel sözlük bağlantısı üretir; özel sözlüğün tarayıcıda kontrolü ayrı bir adımdır. Özel sözlük seçimlerinin tam listesi geçersiz bir `--sozluk` değerinde gösterilir.

`--json` sürüm 2'de yapılandırılmış sorgu durumlarını verir: `gts.durum` için `bulundu`, `sonuc_yok` veya `hata`; `ozel.durum` için `tarayici_gerekli`. Seçilmemiş kaynak `null`, başarılı GTS yanıtının özgün gövdesi `gts.veri` içindedir. İsteğe bağlı yazar/örnek alanının okunamaması doğrulanmış anlamı silmez. Kişi adı için `ozel.kart_url` doğrudan Kişi Adları kartına götürür; bağlantı kendi başına kaydın varlığını kanıtlamaz. Çıkış kodu: **0** işlenen istek (tarayıcı gerekli olabilir), **1** geçersiz argüman, **2** GTS sorgu hatası (varsa tarayıcı bağlantısı yine verilir).

### Hermes'te hızlı kontrol

[Hermes'in beceri belgelerine](https://hermesagent.com/docs/user-guide/features/skills) göre beceriyi depo dışında da kullanmak için `skills/tdk-sozluk/` klasörünü **kullandığın Hermes profilinin** beceri dizinine kopyala. Varsayılan profilde hedef `~/.hermes/skills/tdk-sozluk/`; adlandırılmış profilde o profilin dizinini kullan. Depoyu klonlamak tek başına kurulum değildir.

Depo dışında yeni bir Hermes oturumu aç. `/tdk-sozluk Aksel isminin anlamı ne?` ile becerinin yüklendiğini ve tarayıcı açmadan Kişi Adları kartı bağlantısını verdiğini kontrol et. Ardından `/tdk-sozluk elma için betikle Güncel Türkçe Sözlük'e bak` diyerek betiğin kurulu beceri klasöründen bulunduğunu kontrol et.

## Test

```bash
node --test tests/tdk.test.mjs
```

GitHub Actions, canlı TDK bağlantısına ihtiyaç duymayan sabit yanıtlarla test eder. Resmî özel sözlük sayfasındaki gerçek sonuç ayrı olarak tarayıcıda kontrol edilir.

`src/index.ts` ve Wrangler dosyaları eski, isteğe bağlı Worker taslağıdır. Beceri bunları yüklemez veya kullanmaz; bu taslak bu sürümün parçası olarak doğrulanmamıştır.
