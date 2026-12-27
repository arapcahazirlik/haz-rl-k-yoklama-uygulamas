# Hazırlık yoklama uygulaması

Hocalar telefondan yoklama alır, yönetici haftalık devamsızlık çizelgesini görür.

Bu depoda öğrenci bilgisi, hoca kodu veya PIN yoktur ve konmamalıdır: depo herkese açıktır. Kayıtlar yöneticinin Google hesabındaki tabloda durur, yalnızca kodla açılır.

| Yer | İçerik |
|---|---|
| `Kod.gs` | Google Apps Script'te çalışan kayıt ve giriş kısmı |
| `src/` | Ekranların kaynağı |
| `docs/` | GitHub Pages'in yayınladığı sayfa. `src/` değişince `node build.mjs` üretir, elle düzenlenmez |
| `test/` | Testler ve yerel deneme sunucusu |
| `KURULUM.md` | Google tarafını sıfırdan kurma adımları |
| `sunucu/` | Kendi sunucusunda çalıştırmak isteyenler için ayrı Node.js sürümü |

```bash
node build.mjs
node --test test/kod.test.js
node test/serve.js
```

`node build.mjs`, Apps Script'e yapıştırılacak `Yoklama-tek-dosya.txt` dosyasını da üretir. `docs/` içindeki sayfanın bağlandığı Google adresi `build.mjs` içindeki `API` satırındadır.
