"use strict";
/**
 * REACTION commands - each one sends an anime reaction VIDEO with an Urdu voice.
 * Use: .hug @user  (or reply to someone with .hug)
 */
const kit = require("../utils/videoKit");

// name: [gif type, Urdu voice ("{a}" = sender, "{b}" = target), emoji, aliases]
const R = {
  hug:      ["hug", "{a} نے {b} کو پیار سے گلے لگا لیا", "🤗", ["jhappi"]],
  love:     ["cuddle", "{a} کہہ رہے ہیں، {b}، مجھے تم سے بہت پیار ہے", "❤️", ["pyar", "ishq"]],
  kiss:     ["kiss", "{a} نے {b} کو پیاری سی چمی دی", "😘", ["chumma"]],
  cuddle:   ["cuddle", "{a} اور {b} ایک دوسرے کے ساتھ لپٹ گئے", "🥰", []],
  pat:      ["pat", "{a} نے {b} کے سر پر پیار سے ہاتھ پھیرا", "🫶", ["shabash"]],
  slap:     ["slap", "{a} نے {b} کو زور دار تھپڑ مار دیا", "👋", ["thappar"]],
  poke:     ["poke", "{a} نے {b} کو انگلی ماری، اٹھو بھئی", "👉", []],
  wave:     ["wave", "{a} نے {b} کو ہاتھ ہلا کر سلام کیا", "👋", ["salam", "hello"]],
  smile:    ["smile", "{a} {b} کو دیکھ کر مسکرا رہے ہیں", "😊", ["muskan"]],
  cry:      ["cry", "{a} رو رہے ہیں، کوئی انہیں چپ کراؤ", "😭", ["rona"]],
  dance:    ["dance", "{a} خوشی سے ناچ رہے ہیں", "💃", ["nach"]],
  happy:    ["happy", "{a} آج بہت خوش ہیں", "😁", ["khush"]],
  highfive: ["highfive", "{a} اور {b} نے ہائی فائیو کیا", "🙌", ["hifive"]],
  blush:    ["blush", "{a} شرما گئے", "☺️", ["sharma"]],
  laugh:    ["laugh", "{a} ہنس ہنس کر لوٹ پوٹ ہو گئے", "😂", ["hansi"]],
  wink:     ["wink", "{a} نے {b} کو آنکھ ماری", "😉", []],
  bite:     ["bite", "{a} نے {b} کو کاٹ لیا", "😬", []],
  punch:    ["punch", "{a} نے {b} کو مکا مار دیا", "👊", ["mukka"]],
  handhold: ["handhold", "{a} نے {b} کا ہاتھ تھام لیا", "🤝", ["haath"]],
  feed:     ["feed", "{a} اپنے ہاتھ سے {b} کو کھانا کھلا رہے ہیں", "🍰", ["khilao"]],
  tickle:   ["tickle", "{a} {b} کو گدگدی کر رہے ہیں", "🤣", ["gudgudi"]],
  sleep:    ["sleep", "{a} اب سونے جا رہے ہیں، شب بخیر", "😴", ["goodnight", "gn"]],
  bored:    ["bored", "{a} بہت بور ہو رہے ہیں", "🥱", []],
  think:    ["think", "{a} گہری سوچ میں ڈوبے ہوئے ہیں", "🤔", ["socho"]],
  thumbsup: ["thumbsup", "{a} نے {b} کو شاباش دی", "👍", ["zabardast"]],
  facepalm: ["facepalm", "{a} نے اپنا سر پکڑ لیا", "🤦", []],
  shrug:    ["shrug", "{a} کہہ رہے ہیں، مجھے کیا پتا", "🤷", []],
  stare:    ["stare", "{a} {b} کو گھور رہے ہیں", "👀", ["ghoor"]],
  pout:     ["pout", "{a} {b} سے ناراض ہو گئے", "😤", ["naraz"]],
  smug:     ["smug", "{a} اکڑ کر بیٹھے ہیں", "😏", []],
  yeet:     ["yeet", "{a} نے {b} کو دور پھینک دیا", "🚀", []],
  nod:      ["nod", "{a} نے ہاں میں سر ہلایا", "🙂", ["haan"]],
  nope:     ["nope", "{a} نے صاف انکار کر دیا", "🙅", ["nahi"]],
  baka:     ["baka", "{a} کہہ رہے ہیں، {b} تم بہت بدھو ہو", "😜", ["pagal"]],
  peck:     ["peck", "{a} نے {b} کے گال پر چمی دی", "💋", []],
  salute:   ["salute", "{a} نے {b} کو سلیوٹ کیا", "🫡", []],
  yawn:     ["yawn", "{a} جمائیاں لے رہے ہیں", "🥱", []],
  gift:     ["happy", "{a} نے {b} کو ایک خوبصورت تحفہ دیا، مبارک ہو", "🎁", ["tohfa", "gifting"]],
  khushamdeed: ["wave", "{a} {b} کو خوش آمدید کہہ رہے ہیں", "🌸", ["swagat"]],
  sorry:    ["pat", "{a} {b} سے معافی مانگ رہے ہیں، پلیز معاف کر دو", "🙏", ["maafi"]],
  thanks:   ["thumbsup", "{a} {b} کا دل سے شکریہ ادا کر رہے ہیں", "💐", ["shukriya"]],
  birthday: ["dance", "سالگرہ مبارک ہو {b}! اللہ آپ کو لمبی زندگی دے", "🎂", ["hbd", "salgirah"]],
};

async function gifUrl(type) {
  const tries = [
    async () => (await kit.getJson("https://nekos.best/api/v2/" + type)).results[0].url,
    async () => (await kit.getJson("https://api.otakugifs.xyz/gif?reaction=" + type)).url,
    async () => (await kit.getJson("https://nekos.life/api/v2/img/" + type)).url,
    async () => (await kit.getJson("https://nekos.best/api/v2/hug")).results[0].url,
  ];
  for (const t of tries) { try { const u = await t(); if (u) return u; } catch (_) {} }
  throw new Error("GIF نہیں مل سکی");
}

module.exports = Object.entries(R).map(([name, [type, line, emoji, aliases]]) => ({
  name, aliases, category: "REACTIONS",
  description: `Reaction video with Urdu voice: .${name} @user`,
  async execute(sock, msg) {
    const jid = msg.key.remoteJid;
    try {
      try { await sock.sendMessage(jid, { react: { text: emoji, key: msg.key } }); } catch (_) {}
      const me = kit.senderOf(msg);
      const target = kit.targetOf(msg);
      const aName = (msg.pushName || "دوست").trim();
      const voice = line.replace("{a}", aName).replace("{b}", target ? "آپ" : "سب دوستوں");
      const capLine = line.replace("{a}", kit.tag(me)).replace("{b}", target ? kit.tag(target) : "سب");
      const [url, audio] = await Promise.all([gifUrl(type), kit.urduVoice(voice)]);
      const video = await kit.gifToVideo(url, audio);
      const mentions = [me, target].filter(Boolean);
      await sock.sendMessage(jid, { video, caption: `${emoji} *${name.toUpperCase()}* ${emoji}\n\n${capLine}\n\n> _MARCO X WAQAR MD_`, mentions, mimetype: "video/mp4" }, { quoted: msg });
    } catch (e) {
      console.error("[" + name + "]", e && e.message);
      try { await sock.sendMessage(jid, { text: "❌ ویڈیو نہیں بن سکی، دوبارہ کوشش کریں۔" }, { quoted: msg }); } catch (_) {}
    }
  },
}));
module.exports.LIST = Object.keys(R);
