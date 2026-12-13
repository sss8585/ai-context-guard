# AI Context Guard Türkçe kullanım kılavuzu

Node.js 22 veya üstü gerekir. Kaynak kodun bulunduğu klasörde:

```sh
npm ci --ignore-scripts
npm run build
node dist/cli.js scan .
```

Paket npm’de yayımlandığında `npm install -g ai-context-guard` komutuyla kurulabilir. Kurulumun ardından `ai-context-guard scan .` komutunu kullanabilirsin.

```sh
node dist/cli.js scan "./ornek-proje" --format json --hide-paths > context.json
node dist/cli.js scan "./ornek-proje" --format html --hide-paths > context.html
node dist/cli.js scan "./ornek-proje" --large-bytes 50000 --fail-on warning
```

Komut tarama sırasında dosya oluşturmaz. Örneklerdeki `>` işareti, kabuğun çıktıyı bir dosyaya yazmasını sağlar. Mevcut dosyayı ezmemek için yeni bir çıktı adı seç ve raporu taranan dizinin dışında tut. HTML dosyasını çevrimdışı açabilirsin. `--hide-paths`, dosya adlarının yerine rapora özgü kimlikler koyar.

## Raporu okuma

- **Büyük dosyalar ve bağlam yükü.** Aday metin dosyaları tahmini token değerine göre sıralanır. Token tahmini, CRLF normalizasyonu sonrasında UTF-8 bayt sayısının dosya başına dörde bölünüp yukarı yuvarlanmasıdır. Dil ve model sonuçları etkiler. Gerçek API kullanımı ve hangi dosyaların oturuma yüklendiği, kullanılan ajana ve oturuma bağlıdır.
- **Gitignore kapsamı.** İç içe kurallar uygulanır. Hariç bırakılmış dizinlere girilmez. Erişilebilen, Gitignore tarafından hariç bırakılan ajan dosyaları ve hassas isimli dosyalar ayrıca incelenebilir. Git indeksi, global hariç tutma kuralları ve Git geçmişi kapsam dışındadır.
- **Ajan dosyaları.** Codex, Claude Code, Cursor ve Copilot kural dosyaları envantere alınır. Basit tekrar ve çelişki denetimi, aynı veya üst dizinde birebir eşleşen emir ifadelerini karşılaştırır. Ajanlar arasındaki farklılıklar veya kapsam kuralları bulguyu açıklayabilir.
- **Hassas bilgiler.** Raporda eşleşen değer yerine kural adı ve konum bulunur. Şüpheli bulguları dosyada yerel olarak doğrula. Dosya adlarını da gizlemek için `--hide-paths` kullan.
- **Tarama sınırları.** Varsayılan içerik okuma sınırı dosya başına 1 MiB, tarama sınırı 50.000 girdidir. İkili dosyalar, sembolik bağlantılar ve yaygın bağımlılık veya önbellek klasörleri atlanır. JSON ve HTML’de kapsam sayaçları bulunur.

CI için `--fail-on high` veya `--fail-on warning` kullanılabilir. Çıkış kodu `0` tamamlanan tarama, `1` eşik düzeyinde bulgu ve `2` geçersiz komut veya başarısız tarama isteği anlamına gelir. Kurulum npm’e erişir. Tarama yerel çalışır.

Ayrıntılı seçenekler için `node dist/cli.js --help` komutunu çalıştır.

## 2.0.0-dev.0 geliştirme önizlemesi

Bu dal geliştirme önizlemesini içerir. [v1.0.0](https://github.com/sss8585/ai-context-guard/releases/tag/v1.0.0) kararlı sürümdür. Rapor; kaynak kodu, soru bankası, veri, SQL, dokümantasyon, test, medya ve diğer dosyalar için kategori envanteri ve metin token tahmini verir.

`--task "Okuyucu bileşeni hatasını düzelt"` dosya adı ve kategori eşleşmelerine göre adayları sıralar. Araç göreli JavaScript ve TypeScript içe aktarımlarını takip eder. Büyük veri bağımlılıkları için ilgili kayıtlara veya aralıklara bakmayı önerir. Görevin metni rapora yazılmaz. Codex ve Claude Code için ilgili talimat dosyaları aday olarak gösterilir. Taramada erişilebilen Gitignore kapsamındaki talimatlar ayrı bulgular alır.

`--compare-to ../onceki-rapor.json` iki yerel taramanın envanter farkını gösterir. Yeni JSON çıktısı şema 2 kullanır. V1 raporlarıyla toplam karşılaştırma, V2 raporlarıyla ayrıca kategori karşılaştırması yapılabilir. Şema 1 çıktısına bağlı otomasyonlarda V1 sürümünü kullan. Aynı kökü, hariç tutma kapsamını ve okuma sınırlarını kullan. Farklar tahmini envanter değişimini gösterir.

[V2 yol haritası](roadmap-v2.md)
