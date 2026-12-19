# AGENTS.md

Bu deponun birincil ürünü [TDK Sözlük ajan becerisi](skills/tdk-sozluk/SKILL.md). Kullanım akışı için o dosyayı ve [README](README.md) dosyasını esas al.

- CLI özel sözlükler için yalnızca resmî bağlantı üretir. Ajan varsayılan olarak tarayıcı açmaz ve bağlantıyı doğrulanmış sonuç olarak sunmaz.
- Güncel Türkçe Sözlük'te geçerli boş sonuç, erişim hatası ve beklenmeyen yanıtı ayrı tut.
- Beceri değişikliklerinde `node --test tests/tdk.test.mjs` çalıştır. Testlerin canlı TDK bağlantısına ihtiyacı olmamalı.
- Worker taslağı beceriden ayrıdır; beceri için Worker dağıtımı gerekmez.
