# Şehirler Yarışıyor — TikTok Live Türkiye Haritası

**Şehirler Yarışıyor**, TikTok Live yayıncıları için geliştirilmiş gerçek zamanlı ve interaktif bir **81 İl Türkiye Haritası** oyunudur. İzleyiciler canlı yayın sohbetinde kendi şehirlerini yazarak takımlarına katılır, gönderdikleri TikTok hediyeleri ile şehirlerine kulübeler, müstakil evler, apartmanlar, gökdelenler ve anıtlar inşa ederek şehirlerini Türkiye birinciliğine taşır.

Windows 10/11 ve macOS (Apple Silicon / Intel) üzerinde sıfır derleme (sıfır C++ / `node-gyp` bağımlılığı) ile saniyeler içinde çalışır; **OBS Studio Browser Source** ve **TikTok Live 9:16 dikey yayın** formatıyla tam uyumludur.

---

## Özellikler

- **81 İl Gerçek Türkiye Haritası:** Adana (`01`) ile Düzce (`81`) arasındaki tüm iller, resmi Türkçe karakter desteği ve canlı ısı haritası (choropleth) renklendirmesiyle gösterilir.
- **Türkçe Yerel Dil (`tr-TR`) Akıllı Yorum Eşleştirme:**
  - Şehir adı: `İstanbul`, `istanbul`, `İSTANBUL`, `Şanlıurfa`, `Diyarbakır`, `Iğdır`, `Ağrı`, `Muğla`, `Çanakkale`
  - Komutlar: `!katil 34`, `!katıl istanbul`, `!KATİL 06`, `!sehir Ankara`, `!şehir izmir` (`sehirde`, `ilk` gibi kelimeler komut sayılmaz)
  - Plaka kodları: `34`, `06`, `35`, `61`. Plaka yalnızca **tek başına** yazılırsa ya da `!` / `/` ile başlayan bir komutta (`!il 1`, `/şehir 10`) geçerlidir; "il 1. sırada", "şehir 10 numara", "34 yaşındayım" gibi cümleler şehre katmaz. Ön eksiz `şehir ankara` gibi şehir adları çalışmaya devam eder.
  - Yaygın kısaltmalar ve lakaplar: `urfa`, `antep`, `maras`, `afyon`, `icel`, `izmit`, `adapazari`, `antakya`, `ist`
- **Hediye → Yapı Kademeleri & Şehir Seviyeleri:**
  - `Gül` / `TikTok` / `Dondurma` (`1 coin`) → **+1 Ev** (`Kulübe`)
  - `Parmak Kalp` (`5 coin`) → **+3 Ev** (`Müstakil Ev`)
  - `Donut` / `Parfüm` / `Kuğu` (`20–50 coin`) → **+10 / +12 Ev** (`Apartman`)
  - `Galaksi` (`1000 coin`) → **+60 Ev** (`Gökdelen`)
  - `Aslan` / `Evren` (`29999+ coin`) → **+250 Ev** (`Anıt`)
  - Diğer tüm TikTok hediyeleri jeton (`diamondCount`) değerine göre otomatik hesaplanır.
  - Seri (streak / combo) hediyeler çift sayım olmadan anlık delta ile işlenir.
- **Şehir Seviyeleri:** `0` Boş → `1–4` Köy → `5–19` Kasaba → `20–49` İlçe → `50–149` Metropol → `150+` Başkent (Altın Taç).
- **Rekabet Paketi:**
  - `⛈️ Fırtına` (`-5 Ev`) ve `☄️ Meteor` (`-25 Ev`) ile lider şehre sabotaj; `🛡️ Kalkan` ile `30 sn` koruma. Rakip şehir yoksa sabotaj boşa gider, kendi şehrinize asla zarar vermez.
  - Tur zamanlayıcısı (`3 dk`, `5 dk`, `10 dk`, `Sınırsız`), son 60 saniyede `2x Altın Dakika` ve tur sonunda **Tur Şampiyonu** ekranı.
  - **Otomatik yeni tur (v1.11):** Yayıncı Paneli'nde ve yönetici panelinde **Otomatik Yeni Tur** açıkken her tur bitince, şampiyon ekranından ~10 saniye sonra yeni tur kendiliğinden başlar ve süre hemen işler; her turda elle **Başlat**'a basmanız gerekmez. Kapalıyken yeni turun süresi ilk hediyede ya da **Başlat** ile başlar. Ayar oyunla birlikte kaydedilir.
  - Aynı şehirde 20 sn içinde 3+ farklı izleyici hediye atarsa `🔥 1.5x` takım ateşi; her şehrin `👑 Belediye Başkanı`.
  - İzleyicilerin seçtiği şehir turlar arasında korunur; şampiyon ekranı sırasında atılan hediyeler kaybolmaz, yeni tura aktarılır.
- **Ücretsiz Etkileşimler (v1.2):** Hediye göndermeyen izleyiciler de şehrine katkı verir. Şehrini yazan izleyicinin **turdaki ilk beğenisi** hemen **+1 Ev** kurar; ayrıca şehirdeki toplam her `100 ❤️ Beğeni` **+1 Ev**, `➕ Takip` **+1 Ev** (tur başına 1 kez), `🔁 Paylaşım` **+1 Ev** (tur başına en fazla 3). Kişi başı tur sınırı: `2000` beğeni. Yalnızca bir şehre katılmış izleyiciler sayılır; beğeni hediye sıralamasına (İnşaatçılar, Belediye Başkanı) yazılmaz.
- **Otomatik Kayıt (v1.2):** Oyun durumu `data/state.json` dosyasına otomatik kaydedilir. Sunucu kapanırsa (pencere kapandı, bilgisayar yeniden başladı) `npm start` ile aynı turdan devam edilir; süre duraklatılmış olarak döner ve ilk hediyeyle ya da panelden yeniden başlar.
- **Güvenli Kontrol Paneli (v1.2):** Tur sıfırlama, TikTok bağlantısı, demo bot ve test butonları yalnızca yayın bilgisayarından çalışır. Aynı Wi-Fi'deki başka cihazlar OBS görünümünü izleyebilir ama oyunu değiştiremez; başka sitelerden gelen istekler de reddedilir.
- **Admin / Test Paneli ve İzleyici Ekranı:** `/admin` adresinde izleyici adına yorum/hediye/beğeni testi, tek tık senaryolar, canlı önizleme ve olay günlüğü; **İzleyiciler & Yorumlar** sekmesinde yayına giren, yorum yapan, beğenen ya da hediye atan herkes (şehir seçmeyenler dahil) ve tüm canlı sohbet. Ayrıntılar: [Admin / Test Paneli](#admin--test-paneli-admin).
- **Her Yerden Yayın:** TikTok LIVE Studio için tek komutla Cloudflare tüneli (`npm run tunnel`, Windows/macOS çift tıklama başlatıcıları) ve telefon / iPad ekran paylaşımı için yatay oyun modu (`?phone=1`), panelde QR kodla. Ayrıntılar: [Telefondan Yayın](#telefondan-yayın-tiktok-ekran-paylaşımı) ve [TikTok LIVE Studio Kurulumu](#tiktok-live-studio-kurulumu-cloudflare-tüneli).
- **Yeni İzleyici Karşılama:** Yayına ilk kez giren izleyici oyunu kendi başına anlar: haritanın üstünde **"Nasıl oynanır?"** kartı, alt bantta dönen kısa kurallar ve yayına girenlere **"Hoş geldin @ali! Şehrini yorumlara yaz"** bildirimi. Ayrıntılar: [Yeni İzleyici Karşılama](#yeni-izleyici-karşılama).
- **Canlı Liderlik ve Devralma (Takeover):** `#1` sıradaki şehir el değiştirdiğinde canlı yayın ekranında özel **Liderlik Değişti** bildirimi tetiklenir.
- **Dahili Demo Bot & Manuel Simülatör:** Canlı yayın açmadan önce tüm mekanikleri test etmek için 4 farklı hızda (`Yavaş`, `Normal`, `Hızlı`, `Kaos`) Türkçe izleyici botu ve tek tıkla yorum/hediye test araçları.
- **OBS Studio & 9:16 Dikey Yayın Desteği:** Şeffaf arka plan, yeşil perde (chroma key) ve TikTok Live güvenli alan (safe zone) uyumlu yerleşim.

---

## Gereksinimler

- **Node.js `20.0.0` veya üzeri** ([nodejs.org](https://nodejs.org/) üzerinden LTS sürümünü indirebilirsiniz).
- **Git** (isteğe bağlı; ZIP indirerek de kurabilirsiniz).
- Derleyici, Visual Studio Build Tools veya Xcode Command Line Tools **gerekmez**.

---

## Kurulum ve Çalıştırma

### Windows 10 / 11 (PowerShell veya Komut İstemi)

```powershell
# 1. Projeyi indirin ve klasöre girin
git clone https://github.com/rifatcan98/sehirler-yarisiyor.git
cd sehirler-yarisiyor

# 2. Bağımlılıkları kurun (sadece 3 saf JS paket)
npm install

# 3. Sunucuyu başlatın
npm start
```

### macOS (Apple Silicon M1/M2/M3/M4 ve Intel — Terminal)

```bash
# 1. Projeyi indirin ve klasöre girin
git clone https://github.com/rifatcan98/sehirler-yarisiyor.git
cd sehirler-yarisiyor

# 2. Bağımlılıkları kurun
npm install

# 3. Sunucuyu başlatın
npm start
```

Sunucu açıldığında tarayıcınızda şu adreslere gidebilirsiniz:

- **Stüdyo Kontrol Paneli (16:9):** `http://localhost:3000`
- **TikTok Dikey Görünüm (9:16):** `http://localhost:3000/?layout=9x16`
- **Demo Bot ile Hızlı Önizleme:** `http://localhost:3000/?demo=1`
- **Admin / Test Paneli:** `http://localhost:3000/admin`

> Farklı bir port kullanmak için:
> - **macOS / Linux:** `PORT=4000 npm start`
> - **Windows PowerShell:** `$env:PORT=4000; npm start`
> - **Windows CMD (Komut İstemi):** `set PORT=4000 && npm start`

### Admin / Test Paneli (`/admin`)

Oyunu yayına çıkmadan denemek ve yayını takip etmek için tarayıcıda `http://localhost:3000/admin` adresini açın (yayıncı panelindeki **Gelişmiş test paneli** bağlantısı da buraya gider). Üstte iki sekme vardır: **Kontrol** ve **İzleyiciler & Yorumlar**.

**İzleyiciler & Yorumlar** sekmesi (`/admin#izleyiciler`) yayını gören herkesi listeler: yayına girenler, yorum yapanlar, beğenenler ve hediye gönderenler, şehir seçmiş olsun ya da olmasın.

- Üstte özet: yayında görülen, şehir seçen, **şehir seçmeyen** (onlara şehrini yazmasını söyleyebilirsiniz), toplam yorum, beğeni ve hediye jetonu.
- Tablo: profil resmi, takma ad ve `@kullanıcı`, şehir (ya da "Şehir yok"), yorum / beğeni / hediye / ev sayıları, son etkinlik ve son yorum. Arama, "Şehir seçenler / Şehirsizler / Canlı / Test" filtreleri ve sıralama (en çok yorum, beğeni, hediye, ev).
- Bir izleyiciye tıklayınca ayrıntılar ve son yorumları açılır; **Bu izleyici olarak test et** ile Kontrol sekmesine geçip o izleyici adına işlem yapabilirsiniz.
- **Canlı yorumlar:** Şehir yazmayanlar da dahil bütün yorumlar, şehre katılım rozetiyle ("→ İzmir'e katıldı"). Sekme kapalıyken gelen yorum sayısı sekmenin üstünde görünür.

**Kontrol** sekmesi üç sütundan oluşur:

- **Kontroller:** Tur süresi (1/3/5/10 dk, süresiz), başlat/duraklat, **Altın dakikaya atla**, **Turu bitir**, **Otomatik yeni tur** (açıkken her tur bitince yeni tur kendiliğinden başlar ve süre işler), iki tıkla onaylanan **Yeni tur (sıfırla)**; demo bot ve TikTok bağlantısı.
- **Hazır test senaryoları:** Tek tıkla yeni gelenler (yayına giren, şehir yazan / yazmayan izleyiciler), dört şehirlik başlangıç, kıyasıya yarış, liderlik değişimi, meteorla lideri vurma, kalkan engeli, takım ateşi, altın dakika, kalabalık giriş, beğeni yağmuru ve tur sonu hediye kuyruğu. Senaryolar yalnızca adı `test_` ile başlayan izleyicileri kullanır.
- **İzleyici olarak test:** Yeni test izleyicisi ekleyin ya da listeden (arama ve "Yalnızca test_" filtresiyle) birini seçin; o izleyici adına yorum yazın, hediye (×1/×5/×10/×50), beğeni, takip ve paylaşım gönderin. Sabotaj hedefi varsayılan olarak **Otomatik**tir (canlı yayındaki gibi en güçlü rakip); belirli bir şehir seçmek yalnızca test içindir. Her işlemden sonra sunucunun ne yaptığı açıklanır: kaç ev eklendi, hangi çarpan uygulandı, meteor kime düştü, kalkana mı çarptı, tur arasında sıraya mı alındı.
- **Canlı izleme:** Oyunun 9:16 / 16:9 önizlemesi, sıralama (kalkan, takım ateşi, lider) ve filtrelenebilir, duraklatılabilir olay akışı (her satırın ham JSON verisi açılabilir).

Panel, yayıncı paneliyle aynı korumayı kullanır: işlemler yalnızca oyunun çalıştığı bilgisayardan ya da `?admin=ANAHTAR` ile kaydedilmiş bir `ADMIN_TOKEN` ile yapılabilir.

### Otomatik Kayıt ve Uzaktan Kontrol Ayarları

| Ortam Değişkeni | Varsayılan | Açıklama |
| --- | --- | --- |
| `PERSIST` | açık | `0` yapılırsa otomatik kayıt kapanır (her açılışta temiz oyun). |
| `STATE_FILE` | `data/state.json` | Kayıt dosyasının yolu. |
| `ADMIN_TOKEN` | — | Ayarlanırsa paneli **başka bir cihazdan** (ör. tablet) kullanabilirsiniz. |
| `HOST` | `0.0.0.0` | Sadece bu bilgisayardan erişim için `127.0.0.1`. |
| `PUBLIC_URL` | — | Tünelin herkese açık adresi; `npm run tunnel` kendisi ayarlar. Yayıncı Paneli'nde TikTok LIVE Studio linki olarak gösterilir. |

Tamamen yeni bir yayına sıfırdan başlamak için panelden **Yeni Tur / Sıfırla** yapın veya sunucu kapalıyken `data/state.json` dosyasını silin.

Paneli tabletten veya ikinci bilgisayardan yönetmek için sunucuyu bir anahtarla başlatın:
> - **macOS / Linux:** `ADMIN_TOKEN=gizli-anahtar npm start`
> - **Windows PowerShell:** `$env:ADMIN_TOKEN="gizli-anahtar"; npm start`
> - **Windows CMD:** `set ADMIN_TOKEN=gizli-anahtar&& npm start`

Diğer cihazda paneli bir kez `http://BILGISAYAR-IP:3000/?admin=gizli-anahtar` adresiyle açın. Anahtar o tarayıcıya kaydedilir ve adres çubuğundan silinir. OBS'e verdiğiniz adrese anahtar **eklemeyin**; OBS'in yalnızca görüntülemesi yeterlidir.

### Güncellemeleri Alma (`git pull`) ve Sorun Giderme (Windows CMD)

Yeni bir sürüm yayınlandığında (ör. `v1.1.2`), klasörün içinde sırasıyla şu komutları çalıştırın:

```cmd
cd sehirler-yarisiyor
git checkout main
git pull origin main
npm install
npm start
```

Eğer `git pull` yaptığınızda güncellemeler gelmiyorsa:
- **Yanlış daldasınız:** `git branch` ile kontrol edin; `main` dışında bir daldaysanız `git checkout main && git pull origin main` yapın.
- **PR henüz merge edilmemiştir:** GitHub'da açık bir Pull Request varsa önce **Merge pull request** butonuna basıp sonra `git pull` yapın.
- **Yerel değişiklik çakışması vardır:** `git status` çıktısında değiştirilmiş dosya görünüyorsa `git stash && git pull origin main` (veya tüm yerel değişiklikleri sıfırlamak için `git fetch origin && git reset --hard origin/main`) çalıştırın.
- **Eski sunucu veya tarayıcı önbelleği açıktır:** CMD penceresinde `Ctrl + C` ile eski sunucuyu kapatıp `npm start` ile yeniden açın; tarayıcıda `Ctrl + Shift + R` ile önbelleksiz yenileyin.

---

## OBS Studio Browser Source Kurulumu

1. Sunucunun bilgisayarınızda açık olduğundan emin olun (`npm start`).
2. **OBS Studio** içinde **Kaynaklar (Sources)** → **+** → **Tarayıcı (Browser)** ekleyin.
3. Kullanacağınız yayın formatına göre aşağıdaki URL ve çözünürlük ayarlarını girin:

| Yayın Modu | OBS URL | Önerilen Boyut |
| --- | --- | --- |
| **TikTok Live 9:16 (Şeffaf Overlay)** | `http://localhost:3000/?layout=9x16&obs=1&bg=transparent` | `1080 × 1920` |
| **TikTok Live 9:16 (Koyu Arka Plan)** | `http://localhost:3000/?layout=9x16&obs=1` | `1080 × 1920` |
| **TikTok Live 9:16 (Yeşil Perde / Chroma)** | `http://localhost:3000/?layout=9x16&obs=1&bg=chroma` | `1080 × 1920` |
| **Masaüstü Stüdyo 16:9 (Temiz Overlay)** | `http://localhost:3000/?layout=16x9&obs=1&bg=transparent` | `1920 × 1080` |

> 9:16 görünümü kaynağın boyutuna göre otomatik ölçeklenir: `1080 × 1920`, `720 × 1280` veya başka bir dikey boyutta tüm çerçeveyi doldurur; yerleşim ve TikTok güvenli alanları aynı kalır.

4. OBS tarayıcı kaynağı ayarlarında **Özel CSS** alanını temizleyip (varsayılan arka plan şeffaflığı için) **Tamam**'a tıklayın.
5. Canlı yayın bağlantısını ve oyun sıfırlamayı başka bir tarayıcı sekmesinde açtığınız `http://localhost:3000` adresindeki **Yayıncı Paneli** üzerinden yönetin — değişiklikler OBS ekranına WebSocket ile anında yansır.

### URL Parametreleri Referansı

| Parametre | Değerler | Açıklama |
| --- | --- | --- |
| `layout` | `16x9` (varsayılan), `9x16` | Yatay stüdyo veya dikey TikTok Live düzeni |
| `obs` | `0`, `1` | `1` olduğunda yayıncı kontrol çekmecesi ve yardımcı düğmeler gizlenir |
| `bg` | `sea` (varsayılan), `transparent`, `chroma` | Arka plan modu (`chroma` = `#00b140` yeşil perde) |
| `demo` | `0`, `1` | `1` olduğunda sayfa açılır açılmaz demo botu başlatır |
| `safezone` | `0`, `1` | `1` olduğunda 9:16 TikTok arayüz güvenli alan çizgilerini gösterir |
| `sound` | `0`, `1` | `1` olduğunda Web Audio ses efektlerini başlangıçta aktif eder |
| `phone` | `0`, `1` | `1` olduğunda **telefon yayın modu**: kontroller gizli, ekranın tamamını doldurur; varsayılan **yatay** (TikTok oyun modu) (bkz. Telefondan Yayın) |
| `orient` | `landscape` (varsayılan), `portrait` | Yalnızca `phone=1` ile: `portrait` dikey 9:16 telefon yayını |
| `welcome` | `1` (varsayılan), `0` | `0` olduğunda **karşılama bildirimleri** (hoş geldin, oyun sorusuna cevap, "şehrini yaz" çağrısı) gösterilmez |
| `howto` | `1` (varsayılan), `0` | `0` olduğunda **"Nasıl oynanır?"** kurallar kartı ve dönen kural satırları gösterilmez |

---

## Yeni İzleyici Karşılama

Canlı yayını ilk kez açan izleyici, yayıncı kuralları tekrar tekrar anlatmadan oyunu anlasın diye ekranda (yalnızca oyunun kendi görüntüsünde) şunlar gösterilir. TikTok'a hiçbir mesaj gönderilmez.

- **"Nasıl oynanır?" kartı (haritanın ortasında):**
  1. 🏙️ **Şehrini yaz:** yoruma şehrini ya da plakasını yaz (`İzmir`, `34`)
  2. ❤️ **Beğen:** turdaki ilk beğenin +1 ev, şehirde her 100 beğeni +1 ev
  3. 🎁 **Hediye gönder:** 🌹 +1 · 🍩 +10 · 🦁 +250 ev
  4. 🏆 **Kazan:** tur sonunda en çok evi olan şehir şampiyon olur

  Harita boşken (tur başında) kart sürekli görünür; ilk ev kurulunca kaybolur ve sonra **3 dakikada bir 12 saniye** geri gelir. Şampiyon ekranında gösterilmez. iPad'de sağ sütundaki kalıcı "Nasıl oynanır?" kartı aynı kuralları gösterir.
- **Dönen kural satırları:** 16:9'da alttaki **KATIL** bandı 8 saniyede bir sıradaki kuralı gösterir (beğeni, hediye değerleri, takip/paylaşım, sabotaj ve kalkan, altın dakika, takım ateşi). 9:16'da alt bant 30 saniyede bir 7 saniyeliğine bir kural gösterir, sonra canlı akışa döner; yeni bir olay gelirse olay öncelikli.
- **Hoş geldin bildirimi:** Yayına giren izleyiciye haritanın üst kenarında **"👋 Hoş geldin Ali! 👉 Şehrini yorumlara yaz, takımına katıl"**. Aynı anda girenler tek bildirimde selamlanır (**"Hoş geldiniz Ali, Ece ve 3 kişi daha!"**); en fazla 8 saniyede bir bildirim çıkar, aynı kişi 10 dakika içinde tekrar selamlanmaz. Şehri olan izleyiciye **"Tekrar hoş geldin! İzmir takımı seni bekliyor"** denir. Bildirim ilk 3 kartını, hediye şeridini ve alt bandı kapatmaz; liderlik değişince hemen çekilir.
- **Oyun sorusuna cevap:** "Nasıl oynanıyor?", "ne yapıyoruz", "şehir nasıl seçilir?", "kuralları anlamadım" gibi yorumlar yapan izleyiciye adıyla cevap verilir: **"💬 Zeynep, şöyle oynanır: 1️⃣ Yoruma şehrini yaz (İzmir, 34) · 2️⃣ Beğen · 3️⃣ Hediye gönder = ev"**. Şehri olan izleyiciye: **"Ali, İzmir takımındasın! Beğen ve hediye gönder: İzmir'e ev kurulur"**. Yorumun kendisi ekrana yazılmaz, yalnızca ad görünür; "Nasıl oynanır?" kartı da açılır. Aynı kişiye 5 dakikada en fazla bir cevap verilir. "Nasılsın", "ne güzel oyun" gibi sohbetler soru sayılmaz.
- **"Şehrini yaz" çağrısı:** Yayına girip, yorum yapıp ya da beğenip 60 saniye içinde şehir seçmeyen izleyicilerin adı ekranda çağrılır: **"📣 Zeynep, Mert: şehrinizi yazın! 👉 Yoruma şehrinizi yazın (İzmir, 34), takımınıza katılın"**. 20 saniyede bir en fazla 3 isim; her isim bir turda en fazla 2 kez; henüz çağrılmamış olanlar önce; yalnızca son 5 dakikada etkin olanlar; şampiyon ekranında yok.
- **Öncelik:** Bildirimler aynı yerde sırayla çıkar: soru cevabı › hoş geldin › "şehrini yaz" çağrısı; en fazla 8 saniyede bir. Her türün kendi simgesi ve rengi var (💬 altın, 👋 yeşil, 📣 turuncu). Bildirim görünürken "Nasıl oynanır?" kartı haritanın altına kayar, ikisi üst üste binmez.
- **Açma / kapatma:** Yayıncı Paneli → **Yeni izleyici karşılama** bölümündeki **Karşılama bildirimleri** (hoş geldin, soru cevabı ve "şehrini yaz" çağrısı) ve **Kurallar kartı** düğmeleri (bu tarayıcıda hatırlanır). OBS ve telefon için linke `&welcome=0` ve/veya `&howto=0` ekleyin; panelden kapattığınızda kopyalanan OBS linkine kendiliğinden eklenir.

---

## Telefondan Yayın (TikTok Ekran Paylaşımı)

TikTok LIVE Studio'yu kullanamıyorsanız ama telefondan canlı yayın açabiliyorsanız, oyunu telefonun **ekran paylaşımlı LIVE** özelliğiyle yayınlayabilirsiniz. Oyun bilgisayarda çalışır; telefon yalnızca ekranı gösterir ve TikTok bu ekranı yayınlar.

TikTok'un **Mobil Oyun** modu ekranı **yatay** yayınladığı için telefon modu varsayılan olarak **yatay** açılır: solda büyük harita, sağda ilk 3 şehir ve hediye değerleri, altta canlı akış. Telefonu yan çevirin; dik tutarsanız ekranda "Telefonu yan çevirin" uyarısı çıkar. Dikey yayın isterseniz paneldeki **Dikey** seçeneğini kullanın (link sonuna `&orient=portrait` eklenir).

**iPad ile yayın:** Aynı mod iPad'de de çalışır. iPad Safari'nin tam ekranı sol üst köşeye **gizlenemeyen bir X (tam ekrandan çık) tuşu** koyar ve bu tuş yayında da görünür; sayfa bu tuşu kapatamaz. Bu yüzden iPad'de oyunu **Ana Ekrana Ekle** ile uygulama gibi açın: X tuşu ve adres çubuğu olmadan tam ekran açılır (ayrıntılar aşağıdaki tabloda). Safari tam ekranını yine de kullanmak isterseniz başlangıç kartındaki **Safari tam ekranı** kutusunu işaretleyin (seçim hatırlanır); oyun başlığı X tuşunun sağına kayar. iPad'in daha geniş ekranında (4:3) sağ sütunda yeni izleyiciler için bir **Nasıl oynanır?** kartı da gösterilir.

### 1. Bilgisayarda oyunu başlatın

```bash
npm start
```

Açılışta pencerede telefona yazılacak adres de görünür:

```text
📱 Telefon (aynı Wi-Fi): http://192.168.1.25:3000/?phone=1
```

### 2. Telefonda oyunu açın

- Bilgisayarda `http://localhost:3000` adresini açın, **Yayıncı Paneli**'ni açın ve **Telefondan Yayın** bölümündeki **QR kodu** telefon kamerasıyla okutun. Ya da yukarıdaki adresi telefonun tarayıcısına yazın.
- Telefon ile bilgisayar **aynı Wi-Fi**'da olmalıdır. Açılmazsa bilgisayarda güvenlik duvarı uyarısında Node.js için **İzin ver** deyin (Windows: "Özel ağlar").
- Telefon mobil veriyle bağlıysa `npm run tunnel` ile başlatın ve paneldeki **İnternet (tünel)** QR kodunu kullanın.

### 3. Tam ekran ve ekranın açık kalması

| Telefon | Yapılacak |
| --- | --- |
| **Android (Chrome)** | **Otomatik döndürme** açık olsun. **Yayına Başla**'ya dokunun: tam ekran açılır ve ekran yatayda kilitlenir. Tam ekrandan çıkarsanız ekrana bir kez dokunun. |
| **iPhone (Safari)** | Denetim Merkezi'nde **Dikey Yön Kilidi** kapalı olsun. Safari'de sayfa tam ekran olamaz: **Paylaş → Ana Ekrana Ekle** deyin ve oyunu ana ekrandaki **Şehirler** simgesinden açın; adres çubuğu olmadan açılır. |
| **iPad (Safari)** | Önerilen: Panelin **Wi-Fi** QR koduyla açın, **Paylaş → Ana Ekrana Ekle** deyin ve oyunu ana ekrandaki **Şehirler** simgesinden açın: X tuşu ve adres çubuğu olmadan tam ekran. Wi-Fi linki sabit kalır; tünel linki her `npm run tunnel` açılışında değiştiği için ana ekran simgesi onunla eski adrese gider. Safari tam ekranı (başlangıç kartındaki kutu) sol üstte kapatılamayan bir X tuşu gösterir. |

Ekranın kararmasını oyun kendisi engeller, ancak bu yalnızca `https` linkte (tünel) ya da ana ekran uygulamasında çalışır. Wi-Fi linkiyle açtıysanız yayın boyunca **otomatik kilidi kapatın** (iPhone: Ayarlar → Ekran ve Parlaklık → Otomatik Kilit → Hiçbir Zaman; Android: Ayarlar → Ekran → Ekran zaman aşımı).

### 4. Yayını başlatın

1. Telefonu **Rahatsız Etmeyin** moduna alın (bildirimler yayında görünür) ve şarja takın.
2. TikTok → **+** → **LIVE** → **Mobil Oyun / Ekran paylaşımı** seçeneğiyle yayını başlatın (adı ülkeye ve sürüme göre değişebilir).
3. Telefonu **yan çevirin**, tarayıcıya / Şehirler uygulamasına dönün ve **Yayına Başla**'ya dokunun. Kutu kaybolur, ekranda yalnızca oyun kalır; dokunmalar haritayı etkilemez.
4. Bilgisayardaki Yayıncı Paneli'nde kendi kullanıcı adınızı yazıp **Bağlan**'a basın. Yorumlar ve hediyeler telefondaki haritaya yansır.

> - Tur süresi, sıfırlama ve demo bot gibi kontroller bilgisayardaki panelden yapılır; telefon yalnızca görüntüdür.
> - Ses efektlerini telefondan yayına vermek için başlangıç kutusundaki **Ses efektleri** kutucuğunu işaretleyin.
> - Dikey (`orient=portrait`) yayında altta ve üstte boş kalan alan bilerek bırakılmıştır: TikTok'un yorumları ve profil çubuğu oraya gelir.
> - Wi-Fi adresi (ör. `192.168.1.25`) modem yeniden başlayınca değişebilir; ana ekran simgesi açılmazsa paneldeki QR kodu yeniden okutun.

---

## TikTok LIVE Studio Kurulumu (Cloudflare Tüneli)

TikTok LIVE Studio'nun **Link** kaynağı `http://localhost` adreslerini kabul etmez; herkese açık bir `https://` adresi ister. Oyun bunun için ücretsiz **Cloudflare Tunnel** ile birlikte gelir: hesap açmanız ya da `cloudflared`'i elle kurmanız gerekmez, ilk açılışta resmi sürüm GitHub'dan otomatik indirilir (`.tools/cloudflared/`).

### 1. Tüneli başlatın

| Sistem | En kolay yol | Terminalden |
| --- | --- | --- |
| **Windows 10/11** | Klasördeki `TikTok-Studio-Baslat.bat` dosyasına çift tıklayın | `npm run tunnel` (PowerShell veya CMD) |
| **macOS** | Klasördeki `TikTok-Studio-Baslat.command` dosyasına çift tıklayın | `npm run tunnel` (Terminal) |

Bu komut oyun sunucusunu **ve** tüneli birlikte açar (ayrıca `npm start` çalıştırmayın). Birkaç saniye sonra pencerede şuna benzer bir link görürsünüz:

```text
🌐 TikTok LIVE Studio linkiniz hazır (bunu "Link" kaynağına yapıştırın):
   https://ornek-kelimeler.trycloudflare.com/?layout=9x16&obs=1
```

Aynı link, `http://localhost:3000` adresindeki **Yayıncı Paneli**'nde **TikTok LIVE Studio Linki** alanında da görünür (**Kopyala** düğmesi ile).

### 2. TikTok LIVE Studio'ya ekleyin

1. TikTok LIVE Studio'da **Kaynak ekle (+)** → **Link** (bağlantı / web sayfası) seçin.
2. Penceredeki `https://...trycloudflare.com/?layout=9x16&obs=1` linkini yapıştırın.
3. Kaynağı dikey sahnenin tamamını kaplayacak şekilde büyütün (`1080 × 1920`); 9:16 görünüm kendini otomatik ölçekler.
4. Kamerayı oyunun üstünde göstermek isterseniz `&bg=transparent` (şeffaf) ya da `&bg=chroma` (yeşil perde) linklerini kullanın; pencerede üçü de yazılıdır.
5. TikTok bağlantısını, demo botu ve tur sıfırlamayı her zamanki gibi **bu bilgisayarda** `http://localhost:3000` üzerinden yönetin.

> **Önemli:**
> - Yayın boyunca tünel penceresini **kapatmayın**; kapatırsanız TikTok Studio'daki görüntü donar. Kapatmak için pencerede `Ctrl + C`.
> - Ücretsiz hızlı tünelin linki **her açılışta değişir**; yeni yayında TikTok Studio'daki linki güncelleyin (veya aşağıdaki sabit linki kurun).
> - Tünel linkini bilen biri oyunu yalnızca **izleyebilir**: tur sıfırlama, sahte hediye, TikTok bağlantısı gibi kontrol işlemleri tünel üzerinden reddedilir (`403`). Panelin kendisi yalnızca yayın bilgisayarından (`localhost`) veya `ADMIN_TOKEN` ile çalışır.
> - OBS kullanıyorsanız tünele gerek yoktur; OBS'te `http://localhost:3000/...` linkleri daha hızlıdır.

### macOS notları

- `.command` dosyası açılmıyorsa ("tanımlanamayan geliştirici"): dosyaya **sağ tıklayın → Aç → Aç**. Bir kez yeterlidir.
- "İzin reddedildi" hatası alırsanız (ZIP olarak indirdiyseniz) Terminal'de klasörde bir kez çalıştırın: `chmod +x TikTok-Studio-Baslat.command`
- `cloudflared`'i Homebrew ile kurmayı tercih ederseniz (`brew install cloudflared`) betik onu otomatik kullanır.

### Windows notları

- Windows Güvenlik Duvarı `cloudflared` için izin sorarsa **İzin ver** deyin.
- `cloudflared`'i winget ile kurmayı tercih ederseniz (`winget install --id Cloudflare.cloudflared`) betik onu otomatik kullanır.
- Farklı port: PowerShell `$env:PORT=4000; npm run tunnel`, CMD `set PORT=4000&& npm run tunnel`.

### Sabit Link (isteğe bağlı, kendi alan adınızla)

Linkin her yayında aynı kalmasını istiyorsanız, Cloudflare'de yönettiğiniz bir alan adıyla **named tunnel** kurun:

1. Cloudflare panelinde **Zero Trust → Networks → Tunnels → Create a tunnel** (Cloudflared) ile tünel oluşturun ve verilen **token**'ı kopyalayın.
2. **Public Hostname** ekleyin: ör. `oyun.alanadiniz.com` → Service `HTTP` → `127.0.0.1:3000`.
3. Tüneli token ve adresle başlatın:
   - **macOS:** `CLOUDFLARE_TUNNEL_TOKEN=TOKEN PUBLIC_URL=https://oyun.alanadiniz.com npm run tunnel`
   - **Windows PowerShell:** `$env:CLOUDFLARE_TUNNEL_TOKEN="TOKEN"; $env:PUBLIC_URL="https://oyun.alanadiniz.com"; npm run tunnel`

Token bir şifre gibidir: paylaşmayın, ekran yayınında göstermeyin.

### Sorun giderme

| Belirti | Çözüm |
| --- | --- |
| `Cloudflare tüneli 60 saniyede açılamadı` | İnternet bağlantısını kontrol edin; okul/şirket ağları Cloudflare'i engelleyebilir (telefon hotspot'u ile deneyin). `npm run tunnel -- --verbose` ayrıntıyı gösterir. |
| `~/.cloudflared/config.yml` varken hata | Hızlı tünel bu dosyayla çakışabilir; dosyayı geçici olarak başka klasöre taşıyın. |
| Link tarayıcıda açılıyor ama TikTok Studio'da boş | Linkin `https://` ile başladığından ve tünel penceresinin açık olduğundan emin olun; kaynağı silip yeniden ekleyin. |
| `port zaten kullanımda` | Oyun başka pencerede açık. O pencereyi kapatın ya da `npm run tunnel -- --no-server` ile yalnızca tüneli ekleyin (bu durumda Yayıncı Paneli'nde link alanı görünmez, linki tünel penceresinden alın). |
| `Bağımlılıklar kurulu değil` | Klasörde bir kez `npm install` çalıştırın (başlatıcı dosyalar bunu kendisi yapar). |

---

## TikTok Live Bağlantısı

1. TikTok hesabınızda canlı yayını başlatın.
2. Tarayıcıda `http://localhost:3000` adresini açın ve **Yayıncı Paneli**'ni genişletin.
3. **TikTok Kullanıcı Adı** alanına `@` işareti olmadan kullanıcı adınızı yazın (ör. `kullaniciadi`) ve **Bağlan**'a tıklayın.
4. Bağlantı kurulduğunda sohbet yorumları, hediyeler, beğeniler, takipler ve paylaşımlar otomatik olarak haritaya yansımaya başlar.

---

## Geliştirici Komutları & Mimari

```bash
npm start      # Üretim sunucusunu başlatır (node server/index.js)
npm run dev    # Dosya değişikliklerinde otomatik yeniden başlatır (node --watch)
npm run tunnel # Sunucu + Cloudflare tüneli (TikTok LIVE Studio için https linki)
npm test       # Dahili node --test test paketini çalıştırır
npm run test:ui        # Otomatik ekran testleri: tüm yayın düzenleri + yönetici paneli gerçek tarayıcıda
                       # (ilk seferde tarayıcı kurulumu: npx playwright-core install chromium)
npm run release:check  # CHANGELOG ve sürüm numarası kurallarını kontrol eder
```

### Proje Yapısı

```text
sehirler-yarisiyor/
├── server/
│   ├── index.js          # Express statik sunucu + REST API + WebSocket yayın
│   ├── game-engine.js    # 81 il durumu, puanlama, kombo, liderlik ve takeover motoru
│   ├── cities-data.js    # 81 il listesi, plakalar, kısaltmalar ve tr-TR eşleyici
│   ├── gift-catalog.js   # TikTok hediye kademeleri ve jeton -> ev ölçekleme
│   ├── tiktok-bridge.js  # tiktok-live-connector v2 sarmalayıcı (streak-delta, beğeni/takip/paylaşım)
│   ├── state-store.js    # data/state.json otomatik kayıt (atomik yazma)
│   ├── security.js       # Kontrol paneli erişim koruması (yerel / ADMIN_TOKEN / CSRF)
│   ├── network.js        # Telefon linkleri (aynı Wi-Fi adresleri, GET /api/network)
│   ├── chat-intents.js   # Oyun sorusu algılama ("nasıl oynanır?" → ekranda cevap)
│   └── simulator.js      # Türkçe demo botu ve hız profilleri
├── scripts/
│   ├── tunnel.js         # npm run tunnel: cloudflared indir/başlat, TikTok LIVE Studio linki
│   └── check-release.js  # npm run release:check: CHANGELOG ↔ sürüm kuralları
├── TikTok-Studio-Baslat.bat      # Windows: çift tıkla tünel + sunucu
├── TikTok-Studio-Baslat.command  # macOS: çift tıkla tünel + sunucu
├── public/
│   ├── index.html        # Semantik HTML5 kabuğu ve 81 il SVG harita konteyneri
│   ├── admin.html        # Admin / Test Paneli (/admin)
│   ├── manifest.webmanifest + icons/  # "Ana Ekrana Ekle": telefon yayın modu
│   ├── css/              # tokens.css, layout.css, components.css, map-animations.css, admin.css
│   └── js/               # Yerel tarayıcı ES modülleri ve 81 il SVG harita yolları
├── tests/
│   ├── game-engine.test.js       # Oyun motoru, REST API ve WebSocket testleri
│   ├── tiktok-bridge-v3.test.js  # Gerçek TikTok (proto v3) mesajlarıyla bağlantı testleri
│   ├── tunnel.test.js            # Cloudflare tüneli yardımcıları
│   ├── phone-mode.test.js        # Telefon sahnesi, QR kod, ağ linkleri
│   ├── frontend-helpers.test.js  # Tarayıcı yardımcıları (Türkçe ek uyumu, ekrandaki kuralların oyunla uyumu)
│   ├── release.test.js           # CHANGELOG ve sürüm kuralları
│   └── ui/screens.test.js        # Otomatik ekran testleri (hata, taşma, gizli öğe, bant çakışması)
└── .github/                      # PR testleri, otomatik birleştirme, PR şablonu
```

Daha fazla teknik detay ve yol haritası için [AGENTS.md](./AGENTS.md), [ROADMAP.md](./ROADMAP.md) ve [CHANGELOG.md](./CHANGELOG.md) dosyalarına göz atabilirsiniz.

### Katkı Kuralları: Sürüm ve Belgeler (zorunlu)

Her PR (insan ya da yapay zekâ fark etmez) aşağıdakileri **aynı PR içinde** yapar; bu kural atlanamaz (ayrıntı: [AGENTS.md §2.4](./AGENTS.md)):

1. **Sürüm numarası bir adım artırılır** (`vMAJOR.MINOR.PATCH`, örn. `v1.2.3`):
   - **Sondaki sayı (PATCH)**: düzeltmeler ve ufak tefek güncellemeler → `1.2.3` → `1.2.4`
   - **Ortadaki sayı (MINOR)**: orta ölçekli güncellemeler → `1.2.3` → `1.3.0` (sağındaki sayı `0` olur)
   - **Baştaki sayı (MAJOR)**: büyük güncellemeler → `1.2.3` → `2.0.0` (diğer iki sayı `0` olur)
   - Komut: `npm version X.Y.Z --no-git-tag-version`
2. **`CHANGELOG.md`**: en üste yeni sürüm başlığı (`## [X.Y.Z] - YYYY-AA-GG`) ve yapılan **her** değişiklik.
3. **`README.md`**: kullanıcının ya da yayıncının gördüğü / yaptığı bir şey değiştiyse.
4. **`ROADMAP.md`**: planlanan bir madde tamamlandıysa, eklendiyse ya da değiştiyse.
5. **`AGENTS.md`**: API / WebSocket sözleşmesi, dosya haritası ya da kurallar değiştiyse.

**Her özellik / düzeltme için yeni bir sohbet (Claude Code oturumu) açılır.** Yeni oturum önceki sohbetleri bilmez; proje hafızası [AGENTS.md](./AGENTS.md) dosyasıdır (`CLAUDE.md` onu her oturumda otomatik yükler, başlangıç listesi §0). Bir oturumda sonraki oturumların bilmesi gereken bir şey öğrenildiyse aynı PR'da AGENTS.md'ye yazılır.

`npm test` ve PR kontrolü (`npm run release:check`) bu kurallara uyulmazsa başarısız olur; testler geçmeyen PR otomatik birleştirilmez.

Ekranda görünen bir şeyi (HTML, CSS, tarayıcı kodu) değiştiren her PR ayrıca **otomatik ekran testlerinden** (`npm run test:ui`) geçmelidir. Bu testler oyunu 16:9, OBS 9:16, telefon (yatay/dikey), iPad ve yönetici panelinde gerçek bir tarayıcıda açar; tarayıcı hatası, gizli olması gerekip görünen öğe, sahneden taşan bant ya da kart, üst üste binen bantlar ve stilsiz kalan bileşenler varsa PR birleştirilmez.

---

## Lisans

MIT Lisansı ile sunulmaktadır. Türkiye haritası SVG il sınırları MIT lisanslı `turkey-map-react` projesinden türetilmiştir.
