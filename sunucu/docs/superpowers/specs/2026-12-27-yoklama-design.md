# Yoklama uygulaması: tasarım

**Amaç:** Hocalar telefondan birkaç dokunuşla yoklama alsın, koordinatör haftalık devamsızlık çizelgesini görsün. Öğrenci listesi ve kayıtlar giriş yapmadan görülemez, değiştirilemez.

## Yaklaşımlar
1. **Node.js + SQLite, tek sunucu (seçilen):** kurulumu ve yedeği basit. Bir sunucu gerektirir.
2. Yalnızca tarayıcıda çalışan sayfa: sunucu istemez, ancak hocaların kayıtları ortak bir yerde toplanamaz.
3. Hazır bulut veritabanı: sunucu bakımı yoktur, ancak öğrenci verisi üçüncü tarafa gider.

## Kurallar
- Hocalar ortak kodla girer, cihaz kodu 180 gün hatırlar. Yönetici PIN'i ayrıdır, oturumu 12 saattir. Kod ve PIN adreslerde yer almaz, veritabanında özetlenmiş saklanır.
- Bir sınıf, ders ve tarih için tek yoklama vardır. Ders 1-8 saattir. Devamsızlık 1 saat ile ders saati arasındadır.
- Haftalar pazartesi başlar. 1. hafta dönem başlangıcının haftasıdır. Kayıt başlangıç haftasından önceye yoklama girilemez.
- Aynı yoklamayı başkası değiştirdiyse kayıt reddedilir, üzerine sessizce yazılmaz.
- Listeden çıkarılan veya sınıfı değişen öğrencinin geçmiş devamsızlığı korunur.
- Devamsızlık sınırı isteğe bağlıdır ve dönem toplamına uygulanır. %80'inde uyarı, sınırda "doldu" işareti çıkar.
- Excel'den öğrenci yükleme önce önizleme gösterir. Listede olmayan öğrenciyi silmez.
- Yedek kod ve PIN içermez. Geri yükleme her şeyin yerine geçer, öncesinde sunucuda otomatik kopya alınır.
- Örnek öğrenciler uydurmadır ve tek düğmeyle silinir.

## Kapsam dışı
Öğrenci girişi, hoca başına hesap, bildirim, çevrimdışı kayıt, yayına alma.
