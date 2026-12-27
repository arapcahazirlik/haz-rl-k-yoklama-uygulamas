# Yoklama: kurulum (tek dosya)

Yapıştırılacak `Yoklama-tek-dosya.txt` dosyasını önce `node build.mjs` ile üretin.

Bilgisayardan yapın. Üniversitenin Google hesabı varsa onunla giriş yapın. Menü adları dile göre biraz değişebilir; İngilizceleri parantez içindedir.

1. https://script.new adresini açın. Ekrandaki her şeyi silin, `Yoklama-tek-dosya.txt` içeriğinin tamamını yapıştırın (Ctrl+A, Ctrl+C, Ctrl+V). Ctrl+S ile kaydedin.
2. Üstteki işlev listesinden **kurulum** seçin, **Çalıştır**'a (Run) basın. İzin isteyince hesabınızı seçip onaylayın. "Google bu uygulamayı doğrulamadı" çıkarsa **Gelişmiş > ... adlı projeye git** deyin.
3. Alttaki yürütme günlüğünde **hoca kodu** ve **yönetici PIN'i** görünür. Not alın.
4. **Dağıt > Yeni dağıtım** (Deploy > New deployment), dişli > **Web uygulaması** (Web app). Yürüten: **Ben** (Me). Erişim: **Herkes** (Anyone). **Dağıt**'a basın. `/exec` ile biten adres uygulamanızdır.
5. Eski kayıtlar: eski uygulamada Yönetim > Ayarlar > **Yedek indir (JSON)**. Yeni adreste Yönetim > PIN > Ayarlar > **Yedekten geri yükle**. Sayıları karşılaştırın, tutuyorsa adresi ve hoca kodunu hocalara verin.

## Bilmeniz gerekenler
- Kurulum, Google Drive'ınızda "Yoklama kayıtları" adlı bir tablo oluşturur. Öğrenci verisi burada durur: kimseyle paylaşmayın, elle düzenlemeyin.
- "Herkes" seçeneği yalnızca sayfayı açar; öğrenci listesi kod veya PIN olmadan görünmez. Bu seçenek yoksa kurumunuz kapatmıştır.
- PIN unutulursa: Apps Script'te Proje ayarları > Komut dosyası özellikleri'nden `CODE_admin` satırını silin (hoca kodu için `CODE_teacher`), **kurulum** işlevini yeniden çalıştırın. Yeni kod günlükte görünür.
- Yanlış geri yükleme olursa: tabloda **Dosya > Sürüm geçmişi** ile eski hale dönebilirsiniz.
- Kodu sonradan değiştirirseniz: **Dağıt > Dağıtımları yönet > Düzenle > Yeni sürüm**. Adres aynı kalır.
- 10 dakikada 50 hatalı denemeden sonra yeni girişler kısa süre durur; girişi açık olanlar etkilenmez.

Geliştirme: `src/` veya `Kod.gs` değişince `node build.mjs`; testler `node --test test/kod.test.js`; yerel deneme `node test/serve.js`.
