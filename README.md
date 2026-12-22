# Yakıt defteri

Yakıt harcamasını, litreyi ve kilometreyi telefonda tutan ücretsiz web uygulaması (PWA). iPhone ve Android'de ana ekrana eklenir, mağaza gerekmez, internetsiz açılır.

- **Kayıtlar** yalnızca telefondadır (IndexedDB). Sunucu, hesap, izleme yoktur. Araç > Yedek al ile dosya olarak dışa aktarılır.
- **Fiş okuma** telefonda çalışır (Tesseract). Fotoğraf dışarı gönderilmez. Sonuç, litre × birim fiyat = tutar eşitliğiyle doğrulanır.
- **Fiyatlar** EPDK'nın [resmi web servislerinden](https://www.epdk.gov.tr/Detay/Icerik/3-0-226/web-servisler) her sabah alınır (`scripts/update-prices.mjs`): il ve marka bazında benzin, motorin, otogaz. Marka bilinmiyorsa ildeki dağıtıcı fiyatlarının ortancası gösterilir. Bu proje EPDK'nın veya bir akaryakıt şirketinin resmi yayını değildir.
- **Hatırlatmalar** (MTV, muayene, sigorta, kasko, yağ) uygulamada görünür ve alarmlı bir takvim dosyasıyla telefonun takvimine eklenir. Sunucu olmadığı için bildirimi takvim gönderir.
- **Tüketim uyarısı** son dolum alışılmış ortancanın %20 üstündeyse ya da son iki dolum birden %12 üstündeyse çıkar (`js/care.js`).
- **Yıl özeti** (`js/year.js`) toplam yolu, en pahalı ayı, en sık istasyonu ve litre fiyatındaki değişimi gösterir.
- **Tüketim** dolu depodan dolu depoya hesaplanır: aradaki tüm litreler / km. Haftalık ve aylık km, okumalar arasında doğrusal paylaştırılır.

## Yayınlama (GitHub Pages, ücretsiz)

1. Bu klasörü herkese açık bir GitHub deposunun `main` dalına gönder. Depoda kişisel veri yoktur.
2. Settings > Pages > Source: **GitHub Actions**.
3. Actions sekmesinden "Fiyatları güncelle ve yayınla" işini bir kez çalıştır.

## Telefona kurma

- iPhone: adresi Safari'de aç, Paylaş > Ana Ekrana Ekle.
- Android: adresi Chrome'da aç, menü > Ana ekrana ekle / Uygulamayı yükle.

Kayıtları ana ekrandaki uygulamada gir. iPhone'da Safari sekmesiyle ana ekran uygulaması ayrı depolama kullanır.

## Geliştirme

`npm test` hesap ve fiş çözümleme testlerini çalıştırır. Yerelde açmak için: `python3 -m http.server` ve `http://localhost:8000`.

## Üçüncü taraf bileşenler

- [Tesseract.js](https://github.com/naptha/tesseract.js), tesseract.js-core ve Türkçe dil verisi: Apache 2.0 (`vendor/LICENSE.txt`)
- [Barlow](https://github.com/jpt/barlow) yazı tipi: SIL Open Font License 1.1 (`fonts/OFL.txt`)
