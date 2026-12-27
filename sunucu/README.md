# Yoklama

Hazırlık birimi için ders yoklaması ve haftalık devamsızlık çizelgesi.

## Çalıştırma

Node.js 22.13 veya üstü gerekir.

```bash
npm install
npm start
```

Uygulama http://localhost:3000 adresinde açılır. İlk açılışta yönetici PIN'i ve hoca kodu terminale **bir kez** yazılır, not alın. Yönetim ekranı: http://localhost:3000/#/yonetim

## İlk kurulum

1. Yönetim > Ayarlar: örnek verileri silin; birim adını, logoyu, dönem başlangıcını ve dersleri girin.
2. Yönetim > Öğrenciler: Excel listesini yükleyin.
3. Hocalara adresi ve hoca kodunu verin.

## Eski uygulamadan geçiş

1. Eski uygulamada Yönetim > Ayarlar > "Yedek indir (JSON)" ile dosyayı alın.
2. Burada Yönetim > Ayarlar > "Yedekten geri yükle" ile seçin. Önce özet gösterilir.
3. Sınıf, öğrenci ve yoklama sayılarını, birkaç öğrencinin dönem toplamını eskisiyle karşılaştırın.
4. Sayılar tutuyorsa hocalara yeni adresi verin. İki uygulama aynı anda kullanılırsa kayıtlar bölünür.

Dönem başlangıcı (28 Eylül 2026) ve kayıt başlangıcı (5. hafta) da aktarılır. Eski PIN aktarılmaz.

## Sunucuda yayınlama

```bash
docker build -t yoklama .
docker run -d --name yoklama --restart unless-stopped -p 127.0.0.1:3000:3000 -v yoklama-data:/data -e TRUST_PROXY=1 yoklama
docker logs yoklama
```

Öğrenci verisi taşıdığı için uygulamayı internete yalnızca HTTPS ile açın (önüne Caddy veya nginx koyun). `TRUST_PROXY=1` ayarını yalnızca böyle bir ara sunucu varken kullanın. Ara sunucu `X-Forwarded-For` ve `X-Forwarded-Proto` başlıklarını iletmelidir.

| Değişken | Anlamı | Varsayılan |
|---|---|---|
| `PORT` | Port | 3000 |
| `DATA_DIR` | Veritabanı klasörü, kalıcı olmalı | `./data` |
| `ADMIN_PIN`, `TEACHER_CODE` | Yalnızca ilk açılıştaki kodlar | rastgele |
| `TRUST_PROXY` | HTTPS ara sunucusunun arkasında | kapalı |
| `NO_DEMO` | Örnek veri ekleme | kapalı |

PIN unutulursa uygulamayı durdurun, `yoklama.db` içindeki `secrets` tablosundan `admin` satırını silin ve yeniden başlatın. Yeni PIN terminale yazılır.

## Test

```bash
npm test
```
