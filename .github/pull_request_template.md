## Özet

<!-- Ne değişti ve neden? -->

## Sürüm

<!-- Bir tanesini seçin. Kural: AGENTS.md §2.4 -->
- [ ] **PATCH** (`1.2.3` → `1.2.4`): düzeltme / ufak güncelleme
- [ ] **MINOR** (`1.2.3` → `1.3.0`): orta ölçekli güncelleme (yeni özellik), PATCH `0` olur
- [ ] **MAJOR** (`1.2.3` → `2.0.0`): büyük güncelleme, MINOR ve PATCH `0` olur

Yeni sürüm: `vX.Y.Z`

## Belgeler (zorunlu, atlanamaz)

- [ ] `CHANGELOG.md`: bu PR'ın sürüm başlığı ve yapılan **her** değişiklik (`## [X.Y.Z] - YYYY-AA-GG`)
- [ ] `package.json` + `package-lock.json` sürümü: `npm version X.Y.Z --no-git-tag-version`
- [ ] `README.md`: kullanıcının / yayıncının gördüğü ya da yaptığı bir şey değiştiyse
- [ ] `ROADMAP.md`: planlanan bir madde tamamlandıysa, eklendiyse ya da değiştiyse
- [ ] `AGENTS.md`: REST / WebSocket sözleşmesi, dosya haritası ya da kurallar değiştiyse
- [ ] `npm test` ve `npm run release:check` geçiyor
- [ ] Ekranda görünen bir şey değiştiyse `npm run test:ui` geçiyor (yeni düzen / bileşen için test eklendi)

## Test

<!-- Nasıl test edildi? (komutlar, tarayıcı kontrolü, ekran düzenleri) -->
