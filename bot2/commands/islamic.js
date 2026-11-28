"use strict";
/**
 * ISLAMIC commands - every command replies with: text + a video (with sound) + a voice note.
 * .quran 2:255 | .surah 36 | .ayatulkursi | .hadees [book] [number] | .durood | .kalma [1-6]
 * .dua | .namaz [city] | .hijri | .asmaulhusna [1-99] | .islamicquote | .tasbeeh | .jumma | .ramzan
 */
const fs = require("fs");
const path = require("path");
const kit = require("../utils/videoKit");

const FOOT = "\n\n> _🕌 MARCO X WAQAR MD_";
const BG = () => {
  for (const f of ["../assets/islamic.jpg", "../assets/bot.jpg", "../assets/thumb.jpg"]) {
    const p = path.join(__dirname, f);
    if (fs.existsSync(p)) return fs.readFileSync(p);
  }
  return null;
};
const rnd = (n) => 1 + Math.floor(Math.random() * n);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const SURAH_AYAHS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];

/** Sends text + video + voice note. `audio` = Buffer or remote URL. */
async function deliver(sock, msg, text, audio, { voiceAudio } = {}) {
  const jid = msg.key.remoteJid;
  const img = BG();
  let sentVideo = false;
  if (img) {
    try {
      const vid = await kit.imageToVideo(img, audio, 90);
      await sock.sendMessage(jid, { video: vid, caption: text + FOOT, mimetype: "video/mp4" }, { quoted: msg });
      sentVideo = true;
    } catch (e) { console.error("[islamic] video failed:", e.message); }
  }
  if (!sentVideo) await sock.sendMessage(jid, { text: text + FOOT }, { quoted: msg });
  try {
    const vb = voiceAudio || (Buffer.isBuffer(audio) ? audio : null);
    if (vb) await sock.sendMessage(jid, await kit.toVoiceNote(vb), { quoted: msg });
    else if (typeof audio === "string") await sock.sendMessage(jid, { audio: { url: audio }, mimetype: "audio/mpeg" }, { quoted: msg });
  } catch (e) { console.error("[islamic] voice failed:", e.message); }
}

function wrap(name, aliases, description, fn) {
  return {
    name, aliases, description, category: "ISLAMIC",
    async execute(sock, msg, args) {
      const jid = msg.key.remoteJid;
      try {
        try { await sock.sendMessage(jid, { react: { text: "🕋", key: msg.key } }); } catch (_) {}
        await fn(sock, msg, args || []);
        try { await sock.sendMessage(jid, { react: { text: "✅", key: msg.key } }); } catch (_) {}
      } catch (e) {
        console.error("[" + name + "]", e && e.message);
        try { await sock.sendMessage(jid, { react: { text: "❌", key: msg.key } }); } catch (_) {}
        await sock.sendMessage(jid, { text: "❌ معذرت، ابھی یہ کمانڈ کام نہیں کر سکی۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔\n_" + String(e && e.message).slice(0, 100) + "_" }, { quoted: msg });
      }
    },
  };
}

async function sendAyah(sock, msg, s, a, title) {
  const d = await kit.getJson(`https://api.alquran.cloud/v1/ayah/${s}:${a}/editions/quran-uthmani,ur.jalandhry,ar.alafasy`);
  const [ar, ur, au] = d.data;
  const text = `📖 *${title || "QURAN-E-PAK"}*\n\n🕌 *سورۃ:* ${ar.surah.name} (${ar.surah.englishName}) — آیت ${ar.numberInSurah}\n\n${ar.text}\n\n🇵🇰 *اردو ترجمہ:*\n${ur.text}`;
  const rec = await kit.getBuffer(au.audio);
  let audio = rec;
  try { audio = await kit.joinAudio([rec, await kit.urduVoice(ur.text)]); } catch (_) {}
  await deliver(sock, msg, text, audio);
}

const DUROOD = [
  { n: "درود ابراہیمی", ar: "اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ، اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ", ur: "اے اللہ! محمد ﷺ اور آلِ محمد پر رحمت نازل فرما جیسے تو نے ابراہیم اور آلِ ابراہیم پر رحمت نازل فرمائی، بے شک تو تعریف والا بزرگی والا ہے۔" },
  { n: "مختصر درود شریف", ar: "صَلَّى اللَّهُ عَلَيْهِ وَآلِهِ وَسَلَّمَ", ur: "اللہ تعالیٰ آپ ﷺ پر اور آپ کی آل پر رحمت اور سلامتی نازل فرمائے۔" },
  { n: "درود تاج کا آغاز", ar: "اللَّهُمَّ صَلِّ عَلَى سَيِّدِنَا وَمَوْلَانَا مُحَمَّدٍ صَاحِبِ التَّاجِ وَالْمِعْرَاجِ وَالْبُرَاقِ وَالْعَلَمِ", ur: "اے اللہ! ہمارے سردار و آقا محمد ﷺ پر رحمت نازل فرما جو تاج، معراج، براق اور جھنڈے والے ہیں۔" },
  { n: "درود رحمت", ar: "اللَّهُمَّ صَلِّ وَسَلِّمْ وَبَارِكْ عَلَى سَيِّدِنَا مُحَمَّدٍ وَعَلَى آلِهِ وَصَحْبِهِ أَجْمَعِينَ", ur: "اے اللہ! ہمارے سردار محمد ﷺ، ان کی آل اور تمام صحابہ پر رحمت، سلامتی اور برکت نازل فرما۔" },
];
const KALMAS = [
  { n: "پہلا کلمہ طیب", ar: "لَا إِلٰهَ إِلَّا اللّٰهُ مُحَمَّدٌ رَّسُوْلُ اللّٰهِ", ur: "اللہ کے سوا کوئی معبود نہیں، محمد ﷺ اللہ کے رسول ہیں۔" },
  { n: "دوسرا کلمہ شہادت", ar: "أَشْهَدُ أَنْ لَّا إِلٰهَ إِلَّا اللّٰهُ وَحْدَهُ لَا شَرِيْكَ لَهُ وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُوْلُهُ", ur: "میں گواہی دیتا ہوں کہ اللہ کے سوا کوئی معبود نہیں، وہ اکیلا ہے اس کا کوئی شریک نہیں، اور میں گواہی دیتا ہوں کہ محمد ﷺ اس کے بندے اور رسول ہیں۔" },
  { n: "تیسرا کلمہ تمجید", ar: "سُبْحَانَ اللّٰهِ وَالْحَمْدُ لِلّٰهِ وَلَا إِلٰهَ إِلَّا اللّٰهُ وَاللّٰهُ أَكْبَرُ وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللّٰهِ الْعَلِيِّ الْعَظِيْمِ", ur: "اللہ پاک ہے، سب تعریفیں اللہ کے لیے ہیں، اللہ کے سوا کوئی معبود نہیں، اللہ سب سے بڑا ہے، اور گناہوں سے بچنے اور نیکی کرنے کی طاقت صرف اللہ کی طرف سے ہے۔" },
  { n: "چوتھا کلمہ توحید", ar: "لَا إِلٰهَ إِلَّا اللّٰهُ وَحْدَهُ لَا شَرِيْكَ لَهُ لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ يُحْيِيْ وَيُمِيْتُ وَهُوَ حَيٌّ لَّا يَمُوْتُ أَبَدًا أَبَدًا ذُو الْجَلَالِ وَالْإِكْرَامِ بِيَدِهِ الْخَيْرُ وَهُوَ عَلَىٰ كُلِّ شَيْءٍ قَدِيْرٌ", ur: "اللہ کے سوا کوئی معبود نہیں، وہ اکیلا ہے، اسی کی بادشاہی اور اسی کی تعریف ہے، وہی زندہ کرتا اور مارتا ہے، وہ ہمیشہ زندہ ہے، اسی کے ہاتھ میں بھلائی ہے اور وہ ہر چیز پر قادر ہے۔" },
  { n: "پانچواں کلمہ استغفار", ar: "أَسْتَغْفِرُ اللّٰهَ رَبِّيْ مِنْ كُلِّ ذَنْبٍ أَذْنَبْتُهُ عَمَدًا أَوْ خَطَأً سِرًّا أَوْ عَلَانِيَةً وَأَتُوْبُ إِلَيْهِ", ur: "میں اللہ سے جو میرا رب ہے ہر گناہ کی معافی مانگتا ہوں جو میں نے جان بوجھ کر یا بھول کر، چھپ کر یا کھلم کھلا کیا، اور اسی کی طرف توبہ کرتا ہوں۔" },
  { n: "چھٹا کلمہ رد کفر", ar: "اَللّٰهُمَّ إِنِّيْ أَعُوْذُ بِكَ مِنْ أَنْ أُشْرِكَ بِكَ شَيْئًا وَّأَنَا أَعْلَمُ بِهِ وَأَسْتَغْفِرُكَ لِمَا لَا أَعْلَمُ بِهِ تُبْتُ عَنْهُ وَتَبَرَّأْتُ مِنَ الْكُفْرِ وَالشِّرْكِ", ur: "اے اللہ! میں تیری پناہ مانگتا ہوں کہ جان بوجھ کر کسی کو تیرا شریک بناؤں، اور جو نہیں جانتا اس کی معافی مانگتا ہوں، میں نے اس سے توبہ کی اور کفر و شرک سے بیزار ہوا۔" },
];
const DUAS = [
  { n: "کھانے سے پہلے", ar: "بِسْمِ اللّٰهِ وَعَلَىٰ بَرَكَةِ اللّٰهِ", ur: "اللہ کے نام سے اور اللہ کی برکت پر (کھانا شروع کرتا ہوں)۔" },
  { n: "کھانے کے بعد", ar: "الْحَمْدُ لِلّٰهِ الَّذِيْ أَطْعَمَنَا وَسَقَانَا وَجَعَلَنَا مُسْلِمِيْنَ", ur: "سب تعریفیں اللہ کے لیے جس نے ہمیں کھلایا، پلایا اور مسلمان بنایا۔" },
  { n: "سونے سے پہلے", ar: "اللّٰهُمَّ بِاسْمِكَ أَمُوْتُ وَأَحْيَا", ur: "اے اللہ! تیرے ہی نام کے ساتھ مرتا (سوتا) ہوں اور جیتا (جاگتا) ہوں۔" },
  { n: "جاگنے کے بعد", ar: "الْحَمْدُ لِلّٰهِ الَّذِيْ أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُوْرُ", ur: "سب تعریفیں اللہ کے لیے جس نے ہمیں موت (نیند) کے بعد زندگی دی اور اسی کی طرف لوٹنا ہے۔" },
  { n: "گھر سے نکلتے وقت", ar: "بِسْمِ اللّٰهِ تَوَكَّلْتُ عَلَى اللّٰهِ وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللّٰهِ", ur: "اللہ کے نام سے، میں نے اللہ پر بھروسہ کیا، اور طاقت صرف اللہ کی طرف سے ہے۔" },
  { n: "والدین کے لیے", ar: "رَّبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِيْ صَغِيْرًا", ur: "اے میرے رب! ان دونوں پر رحم فرما جیسے انہوں نے بچپن میں مجھے پالا۔" },
  { n: "علم میں اضافہ", ar: "رَّبِّ زِدْنِيْ عِلْمًا", ur: "اے میرے رب! میرے علم میں اضافہ فرما۔" },
  { n: "دنیا و آخرت کی بھلائی", ar: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَّفِي الْآخِرَةِ حَسَنَةً وَّقِنَا عَذَابَ النَّارِ", ur: "اے ہمارے رب! ہمیں دنیا میں بھلائی دے اور آخرت میں بھلائی دے اور ہمیں آگ کے عذاب سے بچا۔" },
];
const QUOTES = [
  "بے شک اللہ صبر کرنے والوں کے ساتھ ہے۔ (البقرہ ۱۵۳)",
  "بے شک ہر مشکل کے ساتھ آسانی ہے۔ (الشرح ۶)",
  "تم مجھے یاد کرو، میں تمہیں یاد رکھوں گا۔ (البقرہ ۱۵۲)",
  "سن لو! اللہ کے ذکر سے ہی دلوں کو اطمینان ملتا ہے۔ (الرعد ۲۸)",
  "تم میں سب سے بہتر وہ ہے جو قرآن سیکھے اور سکھائے۔ (صحیح بخاری)",
  "مسکرا کر اپنے بھائی سے ملنا بھی صدقہ ہے۔ (ترمذی)",
  "اعمال کا دارومدار نیتوں پر ہے۔ (صحیح بخاری)",
  "اللہ کی رحمت سے مایوس نہ ہو۔ (الزمر ۵۳)",
  "طاقتور وہ نہیں جو پچھاڑ دے، طاقتور وہ ہے جو غصے میں خود پر قابو رکھے۔ (صحیح بخاری)",
  "پاکیزگی آدھا ایمان ہے۔ (صحیح مسلم)",
];
const BOOKS = { bukhari: ["urd-bukhari", "صحیح بخاری", 7563], muslim: ["urd-muslim", "صحیح مسلم", 7500], abudawud: ["urd-abudawud", "سنن ابو داؤد", 5274], tirmidhi: ["urd-tirmidhi", "جامع ترمذی", 3956], ibnmajah: ["urd-ibnmajah", "سنن ابن ماجہ", 4341], nasai: ["urd-nasai", "سنن نسائی", 5758] };

async function arUr(item, title) {
  const text = `${title}\n\n✨ *${item.n}*\n\n${item.ar}\n\n🇵🇰 *ترجمہ:*\n${item.ur}`;
  let audio;
  try { audio = await kit.joinAudio([await kit.urduVoice(item.ar, "ar"), await kit.urduVoice(item.ur, "ur")]); }
  catch (_) { audio = await kit.urduVoice(item.ur, "ur"); }
  return { text, audio };
}

module.exports = [
  wrap("quran", ["ayah", "ayat", "aayat"], "Quran ayah with recitation + Urdu translation. .quran 2:255 (empty = random)", async (sock, msg, args) => {
    const m = String(args.join(" ")).match(/(\d{1,3})\s*[:\s]\s*(\d{1,3})/);
    let s, a;
    if (m) { s = +m[1]; a = +m[2]; } else { s = rnd(114); a = rnd(SURAH_AYAHS[s - 1]); }
    if (s < 1 || s > 114 || a < 1 || a > SURAH_AYAHS[s - 1]) throw new Error("غلط سورۃ/آیت نمبر — مثال: .quran 2:255");
    await sendAyah(sock, msg, s, a);
  }),
  wrap("surah", ["sura", "tilawat"], "Full surah recitation (Mishary Alafasy). .surah 36", async (sock, msg, args) => {
    const s = parseInt(args[0], 10) || pick([1, 36, 55, 56, 67, 18, 112, 113, 114]);
    if (s < 1 || s > 114) throw new Error("سورۃ نمبر 1 سے 114 تک لکھیں — مثال: .surah 36");
    const info = (await kit.getJson(`https://api.alquran.cloud/v1/surah/${s}`)).data;
    const url = `https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/${s}.mp3`;
    const text = `📖 *سورۃ ${info.name}* (${info.englishName})\n\n🔢 سورۃ نمبر: ${s}\n📜 آیات: ${info.numberOfAyahs}\n🕋 نزول: ${info.revelationType === "Meccan" ? "مکی" : "مدنی"}\n🎙️ قاری: مشاری راشد العفاسی\n\n_ویڈیو میں شروع کی تلاوت ہے، مکمل تلاوت آڈیو میں ہے۔_`;
    await deliver(sock, msg, text, url);
  }),
  wrap("ayatulkursi", ["ayatalkursi", "kursi"], "Ayat-ul-Kursi with recitation + Urdu", async (sock, msg) => sendAyah(sock, msg, 2, 255, "آیت الکرسی")),
  wrap("hadees", ["hadith", "hadis", "nabi", "sunnah"], "Hadees in Urdu with voice. .hadees bukhari 1", async (sock, msg, args) => {
    let key = String(args[0] || "").toLowerCase();
    if (!BOOKS[key]) key = pick(Object.keys(BOOKS));
    const [ed, bookName, max] = BOOKS[key];
    let n = parseInt(args[1] || args[0], 10);
    let h = null;
    for (let i = 0; i < 4 && !h; i++) {
      const num = Number.isFinite(n) && i === 0 ? n : rnd(max);
      try {
        const d = await kit.getJson(`https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${ed}/${num}.min.json`);
        const t = d.hadiths && d.hadiths[0] && String(d.hadiths[0].text || "").trim();
        if (t && t.length > 20) h = { num, t };
      } catch (_) {}
    }
    if (!h) throw new Error("حدیث نہیں مل سکی");
    const body = h.t.length > 1500 ? h.t.slice(0, 1500) + "…" : h.t;
    const text = `📚 *حدیثِ نبوی ﷺ*\n\n📘 *کتاب:* ${bookName}\n🔢 *حدیث نمبر:* ${h.num}\n\n${body}`;
    const audio = await kit.joinAudio([await kit.urduVoice(`${bookName}، حدیث نمبر ${h.num}۔`), await kit.urduVoice(h.t.slice(0, 700))]);
    await deliver(sock, msg, text, audio);
  }),
  wrap("durood", ["darood", "durud", "salawat"], "Durood Shareef with Arabic + Urdu voice", async (sock, msg, args) => {
    const i = parseInt(args[0], 10);
    const item = DUROOD[i >= 1 && i <= DUROOD.length ? i - 1 : 0 + Math.floor(Math.random() * DUROOD.length)];
    const r = await arUr(item, "🌹 *درود شریف* 🌹");
    await deliver(sock, msg, r.text + `\n\n_دوسرا درود: .durood 1 سے ${DUROOD.length}_`, r.audio);
  }),
  wrap("kalma", ["kalima", "kalimas"], "Six Kalimas with voice. .kalma 1-6", async (sock, msg, args) => {
    const i = parseInt(args[0], 10);
    const item = KALMAS[i >= 1 && i <= 6 ? i - 1 : 0];
    const r = await arUr(item, "☪️ *کلمہ*");
    await deliver(sock, msg, r.text + "\n\n_باقی کلمے: .kalma 1 سے 6_", r.audio);
  }),
  wrap("dua", ["duas", "masnoondua"], "Masnoon dua with voice. .dua (random) or .dua 1-" + DUAS.length, async (sock, msg, args) => {
    const i = parseInt(args[0], 10);
    const item = DUAS[i >= 1 && i <= DUAS.length ? i - 1 : Math.floor(Math.random() * DUAS.length)];
    const r = await arUr(item, "🤲 *مسنون دعا*");
    await deliver(sock, msg, r.text + "\n\n_دعاؤں کی فہرست: " + DUAS.map((d, k) => (k + 1) + "-" + d.n).join("، ") + "_", r.audio);
  }),
  wrap("namaz", ["prayertime", "prayer", "salah", "azan"], "Namaz timings. .namaz Lahore", async (sock, msg, args) => {
    const city = args.join(" ").trim() || "Lahore";
    const d = (await kit.getJson(`https://api.aladhan.com/v1/timingsByAddress?address=${encodeURIComponent(city)}&method=1&school=1`)).data;
    const t = d.timings, hj = d.date.hijri;
    const text = `🕌 *نماز کے اوقات — ${city}*\n📅 ${d.date.readable}\n🌙 ${hj.day} ${hj.month.ar} ${hj.year}ھ\n\n🌅 *فجر:* ${t.Fajr}\n☀️ *طلوع آفتاب:* ${t.Sunrise}\n🌞 *ظہر:* ${t.Dhuhr}\n🌤️ *عصر:* ${t.Asr}\n🌇 *مغرب:* ${t.Maghrib}\n🌙 *عشاء:* ${t.Isha}`;
    const audio = await kit.urduVoice(`${city} میں آج نماز کے اوقات۔ فجر ${t.Fajr}، ظہر ${t.Dhuhr}، عصر ${t.Asr}، مغرب ${t.Maghrib}، اور عشاء ${t.Isha}۔ نماز قائم کریں۔`);
    await deliver(sock, msg, text, audio);
  }),
  wrap("hijri", ["islamicdate", "chand"], "Today's Islamic (Hijri) date", async (sock, msg) => {
    const now = new Date(Date.now() + 5 * 3600 * 1000);
    const dd = String(now.getUTCDate()).padStart(2, "0"), mm = String(now.getUTCMonth() + 1).padStart(2, "0");
    const h = (await kit.getJson(`https://api.aladhan.com/v1/gToH/${dd}-${mm}-${now.getUTCFullYear()}`)).data.hijri;
    const text = `🌙 *اسلامی تاریخ*\n\n📅 ${h.day} ${h.month.ar} ${h.year}ھ\n🗓️ ${h.weekday.ar}\n(${h.month.en})`;
    await deliver(sock, msg, text, await kit.urduVoice(`آج اسلامی تاریخ ${h.day} ${h.month.ar}، سن ${h.year} ہجری ہے۔`));
  }),
  wrap("asmaulhusna", ["asma", "99names", "allahnames"], "Names of Allah. .asmaulhusna 1-99", async (sock, msg, args) => {
    const n = Math.min(99, Math.max(1, parseInt(args[0], 10) || rnd(99)));
    const a = (await kit.getJson(`https://api.aladhan.com/v1/asmaAlHusna/${n}`)).data[0];
    const text = `✨ *اسماء الحسنیٰ — ${n}/99*\n\n${a.name}\n_${a.transliteration}_\n📖 ${a.en.meaning}`;
    const audio = await kit.joinAudio([await kit.urduVoice(a.name, "ar"), await kit.urduVoice(`اللہ تعالیٰ کا ${n} واں نام`)]);
    await deliver(sock, msg, text, audio);
  }),
  wrap("islamicquote", ["iquote", "islamicqoute", "bayan"], "Islamic quote with voice", async (sock, msg) => {
    const q = pick(QUOTES);
    await deliver(sock, msg, `💚 *اسلامی قول*\n\n${q}`, await kit.urduVoice(q));
  }),
  wrap("tasbeeh", ["tasbih", "zikr"], "Tasbeeh-e-Fatima with voice", async (sock, msg) => {
    const ar = "سُبْحَانَ اللّٰهِ، الْحَمْدُ لِلّٰهِ، اللّٰهُ أَكْبَرُ";
    const text = `📿 *تسبیحِ فاطمہ*\n\n🔹 سُبْحَانَ اللّٰهِ — 33 مرتبہ\n🔹 الْحَمْدُ لِلّٰهِ — 33 مرتبہ\n🔹 اللّٰهُ أَكْبَرُ — 34 مرتبہ\n\n_ہر فرض نماز کے بعد پڑھیں۔_`;
    const audio = await kit.joinAudio([await kit.urduVoice(ar, "ar"), await kit.urduVoice("ہر نماز کے بعد سبحان اللہ تینتیس مرتبہ، الحمدللہ تینتیس مرتبہ، اور اللہ اکبر چونتیس مرتبہ پڑھیں۔")]);
    await deliver(sock, msg, text, audio);
  }),
  wrap("jumma", ["jummamubarak", "jumuah"], "Jumma Mubarak greeting video", async (sock, msg) => {
    const t = "جمعہ مبارک! اللہ تعالیٰ آپ کی تمام دعائیں قبول فرمائے، اور آپ کو دین و دنیا کی ہر خوشی عطا فرمائے۔ آمین۔";
    await deliver(sock, msg, `🕌 *جمعہ مبارک* 🕌\n\n${t}\n\n_جمعہ کے دن کثرت سے درود شریف پڑھیں۔_`, await kit.urduVoice(t));
  }),
  wrap("ramzan", ["ramadan", "roza"], "Sehri / Iftar dua and timing. .ramzan Lahore", async (sock, msg, args) => {
    const city = args.join(" ").trim() || "Lahore";
    const t = (await kit.getJson(`https://api.aladhan.com/v1/timingsByAddress?address=${encodeURIComponent(city)}&method=1&school=1`)).data.timings;
    const text = `🌙 *رمضان — ${city}*\n\n🍽️ *سحری ختم:* ${t.Imsak}\n🌇 *افطار:* ${t.Maghrib}\n\n🤲 *روزہ رکھنے کی نیت:*\nوَبِصَوْمِ غَدٍ نَّوَيْتُ مِنْ شَهْرِ رَمَضَانَ\n\n🤲 *افطار کی دعا:*\nاللّٰهُمَّ إِنِّيْ لَكَ صُمْتُ وَبِكَ آمَنْتُ وَعَلَيْكَ تَوَكَّلْتُ وَعَلَىٰ رِزْقِكَ أَفْطَرْتُ`;
    await deliver(sock, msg, text, await kit.urduVoice(`${city} میں سحری ${t.Imsak} پر ختم ہوگی اور افطار ${t.Maghrib} پر ہوگا۔`));
  }),
];
