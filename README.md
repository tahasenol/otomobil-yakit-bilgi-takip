# Yakıt defteri

Yakıt harcamasını, litreyi ve kilometreyi telefonda tutan ücretsiz web uygulaması. Güncel il ve marka fiyatlarını getirir, fişi fotoğraftan okur, gerçek tüketimi hesaplar. Hesap yok, mağaza gerekmez, internetsiz açılır.

**[Uygulamayı aç](https://tahasenol.github.io/otomobil-yakit-bilgi-takip/)**

<p align="center">
  <img src="tanitim/ekran-1.jpg" width="24%" alt="Özet: aylık yakıt harcaması ve tüketim uyarısı">
  <img src="tanitim/ekran-2.jpg" width="24%" alt="Dolum ve gider kayıtları">
  <img src="tanitim/ekran-3.jpg" width="24%" alt="MTV, sigorta ve bakım hatırlatmaları">
  <img src="tanitim/ekran-4.jpg" width="24%" alt="Yıl özeti">
</p>

Ekranlardaki kayıtlar örnektir; uygulamadaki “Örnek verilerle gezin” düğmesi aynısını açar.

## Neler yapar

- **Kayıtlar** yalnızca telefondadır (IndexedDB). Sunucu, hesap, izleme yoktur. Araç > Yedek al ile dosya olarak dışa aktarılır.
- **Fiş okuma** telefonda çalışır (Tesseract). Fotoğraf dışarı gönderilmez. Sonuç, litre × birim fiyat = tutar eşitliğiyle doğrulanır.
- **Fiyatlar** EPDK'nın [resmi web servislerinden](https://www.epdk.gov.tr/Detay/Icerik/3-0-226/web-servisler) her sabah alınır (`scripts/update-prices.mjs`): il ve marka bazında benzin, motorin, otogaz. Marka bilinmiyorsa ildeki dağıtıcı fiyatlarının ortancası gösterilir. Bu proje EPDK'nın veya bir akaryakıt şirketinin resmi yayını değildir.
- **Hatırlatmalar** (MTV, muayene, sigorta, kasko, yağ) uygulamada görünür ve alarmlı bir takvim dosyasıyla telefonun takvimine eklenir. Sunucu olmadığı için bildirimi takvim gönderir.
- **Tüketim uyarısı** son dolum alışılmış ortancanın %20 üstündeyse ya da son iki dolum birden %12 üstündeyse çıkar (`js/care.js`).
- **Yıl özeti** (`js/year.js`) toplam yolu, en pahalı ayı, en sık istasyonu ve litre fiyatındaki değişimi gösterir.
- **Tüketim** dolu depodan dolu depoya hesaplanır: aradaki tüm litreler / km. Haftalık ve aylık km, okumalar arasında doğrusal paylaştırılır.

## Telefona kurma

- iPhone: adresi Safari'de aç, Paylaş > Ana Ekrana Ekle.
- Android: adresi Chrome'da aç, menü > Ana ekrana ekle / Uygulamayı yükle.

Kayıtları ana ekrandaki uygulamada gir. iPhone'da Safari sekmesiyle ana ekran uygulaması ayrı depolama kullanır.

## Geliştirme

`npm test` hesap ve fiş çözümleme testlerini çalıştırır. Yerelde açmak için: `python3 -m http.server` ve `http://localhost:8000`. README görselleri `node tanitim/ekran.cjs` ile yenilenir (Playwright gerekir).

`main` dalına gönderilen her değişiklik GitHub Pages'te kendiliğinden yayımlanır; fiyatlar her sabah aynı iş akışıyla yenilenir.

## Üçüncü taraf bileşenler

- [Tesseract.js](https://github.com/naptha/tesseract.js), tesseract.js-core ve Türkçe dil verisi: Apache 2.0 (`vendor/LICENSE.txt`)
- [Barlow](https://github.com/jpt/barlow) yazı tipi: SIL Open Font License 1.1 (`fonts/OFL.txt`)

Yakıt defteri'nin kendisi açık kaynak değildir, tüm hakları saklıdır ([LICENSE](LICENSE)).

---

**In English:** Yakıt defteri is a free, installable fuel log in Turkish. It tracks spending and real consumption, reads receipts on the device, and shows daily fuel prices from Türkiye's energy regulator (EPDK). No account, no server.
