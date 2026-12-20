Bilgi Yarışı'nda sorular hızlı gelir: doğru bil, çabuk bil, seriyi bozma. 8 kategoride 200'den fazla soru var ve oyun Türkçe ile İngilizce oynanır.

## Oyun kipleri

- **Kariyer:** 12 durak, kolaydan zora. Her durak 10 soru; 6 doğru 1 yıldız, 8 doğru 2 yıldız, 10 doğru 3 yıldız. Sıradaki durak, öncekinden en az 1 yıldız alınca açılır.
- **Hızlı oyun:** kategorileri, zorluğu, soru sayısını ve soru başına süreyi sen seçersin.
- **Hayatta kalma:** 3 can. Sorular gittikçe zorlaşır; üç yanlışta oyun biter.
- **Günün sorusu:** her gün herkese aynı 10 soru. Üst üste oynadığın günler seri olarak sayılır.
- **Arkadaşlarınla oyna:** oda kur, kodu ya da davet bağlantısını paylaş. 8 kişiye kadar herkes aynı soruyu aynı anda cevaplar; her sorudan sonra kim ne kadar puan aldı, canlı sıralamada görünür. Herkes soruları kendi dilinde görür, yani Türkçe ve İngilizce oynayanlar aynı odada yarışabilir.

## Puanlama

- Doğru cevabın taban puanı zorluğa göre 100, 150 ya da 200.
- **Hız bonusu:** ne kadar çabuk cevaplarsan o kadar çok; en fazla taban puan kadar.
- **Seri çarpanı:** art arda doğru cevaplar puanı ×1,25'ten başlayıp ×2'ye kadar katlar. Yanlış cevap seriyi sıfırlar.

## Jokerler

- **Yarı yarıya:** iki yanlış seçeneği kaldırır.
- **Ek süre:** soruya 10 saniye ekler (tek oyunculu).
- **Çift puan:** soruyu doğru bilirsen puanın iki katı.
- **Kalkan:** yanlış cevapta serin bozulmaz, hayatta kalmada can gitmez.
- **Pas:** soruyu cezasız geçer (tek oyunculu).

Her jokeri bir oyunda bir kez kullanabilirsin. Günün sorusunda joker yoktur.

## Rozetler ve skor tabloları

14 rozet ve 4 skor tablosu var: toplam doğru, hayatta kalma rekoru, kariyer yıldızları ve çevrimiçi galibiyet. cayadev.com hesabınla girersen ilerlemen, yıldızların ve istatistiklerin her cihazda seninle gelir.

## Kendi soruların

**Soru hazırla** bölümünde kendi soru paketlerini yazarsın: her soruda 4 seçenek, bir doğru cevap, kategori, zorluk ve isteğe bağlı bir bilgi notu. Soruları sonradan düzenleyebilir ya da silebilirsin. Paketlerin cayadev.com hesabınla girdiysen bulutta, girmediysen tarayıcında saklanır (en çok 20 paket, paket başına 200 soru).

- **Tek başına:** paketini "Bu paketle oyna" ile ya da hızlı oyunda paket seçerek oyna.
- **Odada, oda sahibinin paketiyle:** odayı kuran "Sorular" seçiminden kendi paketini seçer; sorular odadaki herkese gider.
- **Herkes soru getirsin:** odadaki her oyuncu paketlerinden birini seçip en çok 5 soru katar. Maçta sorular sırayla karışık gelir; kendi sorun geldiğinde o turu izlersin, sonra kaç kişinin bildiğini görürsün. Kullanılan sorular maçtan sonra odadan kalkar.
- **Paylaş:** paketini "Dışa aktar" ile JSON metni olarak kopyala; arkadaşın "İçe aktar" ile yapıştırarak ya da dosyayı yükleyerek ekler.

Odada taşınan sorular kısaltılır (soru 180, seçenek 70, bilgi notu 150 karakter), çünkü oda durumu 64 KB ile sınırlıdır. Oyuncuların yazdığı sorular yalnız o odada görünür; herkese açık bir paket galerisi yoktur.

JSON biçimi (elle yazmak ya da başka bir araçla üretmek istersen):

```json
{
  "format": 1,
  "pack": "sinif-7b",
  "name": "7-B Fen Tekrarı",
  "questions": [
    {
      "id": "su-dongusu-1",
      "cat": "science",
      "diff": 1,
      "q": "Suyun buharlaşıp bulut olması hangi döngünün parçasıdır?",
      "choices": ["Su döngüsü", "Karbon döngüsü", "Azot döngüsü", "Kaya döngüsü"],
      "answer": 0,
      "fact": "İsteğe bağlı: cevaptan sonra gösterilen kısa bilgi."
    }
  ]
}
```

- `id`: küçük harf, rakam, tire; paket içinde tekil.
- `cat`: `science`, `history`, `geography`, `nature`, `arts`, `tech`, `sports`, `logic` ya da kendi adın (simgesi "karışık" olur).
- `diff`: 1 kolay, 2 orta, 3 zor.
- `choices`: tam 4 farklı seçenek. `answer`: doğru seçeneğin sırası (0-3). Seçenekler oyunda karıştırılır.
- Hatalı sorular atlanır ve nedeni gösterilir; dosya en çok 1 MB olabilir.
- Bütün paketlerin toplamı yaklaşık 240 KB'ı geçemez (bulut kayıt yuvasının sınırı).

## Geliştiriciler için

Oyun derleme gerektirmeyen düz HTML, CSS ve JavaScript'tir; hiçbir bağımlılığı yoktur.

| Dosya | İçerik |
| --- | --- |
| `index.html`, `style.css` | Sayfa ve görünüm |
| `js/engine.js` | Kurallar: puan, jokerler, kariyer, soru seçimi, çok oyunculu maç, oyuncu soruları (DOM'suz, test edilir) |
| `js/game.js` | Ekranlar, soru düzenleyici, oyun akışı ve CaYaGame SDK bağlantısı |
| `js/audio.js` | WebAudio ile anında üretilen ses efektleri (ses dosyası yok) |
| `js/art.js`, `js/fx.js` | SVG simgeler, radar grafiği, arka plan, konfeti |
| `data/packs.json` | Yüklenen soru paketleri; yeni paket eklemek için buraya bir satır ekle |
| `data/questions/tr.json`, `en.json` | Temel paket: 209 soru, iki dilde aynı kimliklerle |
| `locales/` | Arayüz metinleri |
| `tools/make-art.py` | Simge, kapak ve varsayılan profil resmini yeniden çizer (Pillow) |

**Yeni soru eklemek:** iki dil dosyasına da aynı `id`, `cat`, `diff` ve `answer` ile ekle. Çok oyunculu odada herkes soruyu kendi dilinde gördüğü için kimliklerin ve doğru cevap sırasının iki dilde aynı olması gerekir; testler bunu denetler.

**Yerelde çalıştırma:** klasörü herhangi bir yerel sunucuyla aç (`npx http-server`, `python -m http.server`). SDK siteyi bulamayınca tek başına kipe geçer; oyunu iki sekmede açıp ikisinde de "Arkadaşlarınla oyna"ya basarak çok oyunculuyu sunucusuz deneyebilirsin. Başka dil için adrese `?lang=en` ekle.

**Testler:** `npm test` (Node 22+). Kural testleri tek başına çalışır. `cayagame.json` denetimi, SDK uyumu ve tarayıcısız duman testi için GameCaYaDev-System deposunun yanında olması ya da `GAMECAYADEV_SYSTEM=<yol>` verilmesi gerekir.

**game.cayadev.com'a eklemek:** yönetim paneli → Oyun ekle → `CaYatur/CaYaGame-BilgiYarisi`.

## Lisans

Kod ve sorular MIT lisanslıdır (`LICENSE`). Geist yazı tipi Vercel'indir ve SIL Open Font License 1.1 ile dağıtılır (`assets/fonts/OFL-Geist.txt`). Simge ve kapak `tools/make-art.py` ile kodla çizilmiştir; kapaktaki yazılar Inter Display yazı tipiyle (SIL OFL 1.1) oluşturulmuştur.
