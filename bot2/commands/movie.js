"use strict";
/**
 * .movie  -  download a movie of ANY size (2 GB, 3 GB, 5 GB, 10 GB ...) and send it on WhatsApp.
 *
 *   .movie <direct link>        any direct video link (.mp4 / .mkv / .avi ...) or any site yt-dlp supports
 *   .movie <movie name>         searches the free public movie library of archive.org
 *
 * WhatsApp accepts at most 2 GB per file, so a bigger movie is cut into playable parts
 * (Part 1, Part 2, ...) of ~1.9 GB each - every part plays on its own, nothing to join.
 * The file is streamed to disk (never held in RAM) and deleted after sending.
 *
 * Env (optional): MOVIE_MAX_GB (default 10)  -  biggest movie the server will download.
 */
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const { pipeline } = require("stream/promises");
const kit = require("../utils/mediaKit");

const MB = 1024 * 1024;
const GB = 1024 * MB;
const PART_MAX = (parseInt(process.env.MOVIE_PART_MB || "1900", 10) || 1900) * MB; // safe under WhatsApp's 2 GB limit
const MAX_BYTES = (parseFloat(process.env.MOVIE_MAX_GB || "10") || 10) * GB;
const VIDEO_EXT = /\.(mp4|mkv|webm|avi|mov|m4v|ts|flv|wmv|mpg|mpeg|3gp)$/i;
let busy = false; // one movie at a time per bot (disk space)

const human = (b) => (b >= GB ? (b / GB).toFixed(2) + " GB" : (b / MB).toFixed(0) + " MB");
const safeName = (t) => String(t || "movie").replace(/[\/\\:*?"<>|\n\r]/g, "").trim().slice(0, 100) || "movie";
const mimeFor = (ext) => ({ ".mkv": "video/x-matroska", ".webm": "video/webm", ".avi": "video/x-msvideo", ".mov": "video/quicktime" }[ext] || "video/mp4");

function freeBytes(dir) {
  try { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } catch (_) { return Infinity; }
}

/** Search archive.org (free / public-domain films) and return the best video file. */
async function searchArchive(query) {
  const q = `title:(${query}) AND mediatype:(movies)`;
  const r = await axios.get("https://archive.org/advancedsearch.php", {
    params: { q, "fl[]": ["identifier", "title"], "sort[]": "downloads desc", rows: 8, output: "json" },
    timeout: 25000,
  });
  const docs = (r.data && r.data.response && r.data.response.docs) || [];
  for (const d of docs) {
    if (matchScore(query, Array.isArray(d.title) ? d.title[0] : d.title) < 0.6) continue;
    try {
      const meta = await axios.get("https://archive.org/metadata/" + encodeURIComponent(d.identifier), { timeout: 25000 });
      const files = (meta.data && meta.data.files) || [];
      const vids = files.filter((f) => VIDEO_EXT.test(f.name || "") && f.source !== "metadata" && parseInt(f.size || "0", 10) > 20 * MB);
      if (!vids.length) continue;
      // prefer mp4 (plays everywhere), then the biggest (best quality)
      vids.sort((a, b) => (/\.mp4$/i.test(b.name) - /\.mp4$/i.test(a.name)) || parseInt(b.size, 10) - parseInt(a.size, 10));
      const f = vids[0];
      return {
        title: Array.isArray(d.title) ? d.title[0] : d.title || d.identifier,
        url: "https://archive.org/download/" + encodeURIComponent(d.identifier) + "/" + f.name.split("/").map(encodeURIComponent).join("/"),
        size: parseInt(f.size || "0", 10),
        ext: path.extname(f.name).toLowerCase(),
      };
    } catch (_) {}
  }
  return null;
}


/** Words of the movie name, used to check a search result really is that movie. */
const words = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9\u0600-\u06ff\u0900-\u097f ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !["full", "movie", "film", "hd", "the", "official", "hindi", "urdu", "new"].includes(w));
function matchScore(query, title) {
  const q = words(query), t = new Set(words(title));
  if (!q.length) return 0;
  return q.filter((w) => t.has(w)).length / q.length;
}

/** Search YouTube for the FULL movie (60+ minutes) whose title matches the name. */
async function searchYouTube(query) {
  const yts = require("yt-search");
  const seen = new Map();
  for (const q of [query + " full movie", query + " movie", query]) {
    try {
      const r = await yts(q);
      for (const v of (r && r.videos) || []) if (!seen.has(v.videoId)) seen.set(v.videoId, v);
    } catch (_) {}
    const good = [...seen.values()]
      .map((v) => ({ v, score: matchScore(query, v.title) }))
      .filter((x) => x.score >= 0.6 && (x.v.seconds || 0) >= 50 * 60 && !/review|breakdown|explained|reaction|trailer|recap|spoof|scene|song|story in/i.test(x.v.title))
      .sort((a, b) => b.score - a.score || (b.v.views || 0) - (a.v.views || 0));
    if (good.length) {
      const v = good[0].v;
      return { source: "YouTube", title: v.title, url: v.url, thumb: v.thumbnail || v.image, duration: v.timestamp, views: v.views, author: v.author && v.author.name };
    }
  }
  return null;
}

/** Stream a direct link to disk. Returns { file, bytes } or null when the link is a web page. */
async function directDownload(url, dir, onProgress) {
  const res = await axios.get(url, {
    responseType: "stream", timeout: 60000, maxRedirects: 10,
    maxContentLength: Infinity, maxBodyLength: Infinity,
    headers: { "User-Agent": kit.UA || "Mozilla/5.0", Accept: "*/*" },
  });
  const ctype = String(res.headers["content-type"] || "");
  if (/text\/html|application\/json|text\/plain/i.test(ctype)) { res.data.destroy(); return null; }
  const total = parseInt(res.headers["content-length"] || "0", 10);
  if (total && total > MAX_BYTES) { res.data.destroy(); throw new Error("movie is " + human(total) + " - the limit on this server is " + human(MAX_BYTES) + " (set MOVIE_MAX_GB to raise it)"); }
  if (total && freeBytes(dir) < total * 1.1) { res.data.destroy(); throw new Error("not enough free disk space on the server for a " + human(total) + " movie"); }
  let ext = "";
  try { ext = path.extname(new URL(res.request.res.responseUrl || url).pathname).toLowerCase(); } catch (_) {}
  const cd = String(res.headers["content-disposition"] || "");
  const cdName = (/filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(cd) || [])[1];
  if (cdName && VIDEO_EXT.test(cdName)) ext = path.extname(decodeURIComponent(cdName)).toLowerCase();
  if (!VIDEO_EXT.test("x" + ext)) ext = /matroska/i.test(ctype) ? ".mkv" : /webm/i.test(ctype) ? ".webm" : ".mp4";
  const file = path.join(dir, "movie" + ext);
  let got = 0;
  res.data.on("data", (c) => {
    got += c.length;
    if (got > MAX_BYTES) res.data.destroy(new Error("movie is bigger than " + human(MAX_BYTES)));
    if (onProgress) onProgress(got, total);
  });
  await pipeline(res.data, fs.createWriteStream(file));
  if (got < 1024 * 1024) throw new Error("the link did not return a movie file");
  return { file, bytes: got, name: cdName ? decodeURIComponent(cdName) : null };
}

/** Fall back to yt-dlp for streaming sites (YouTube, Dailymotion, Vimeo, ...). */
async function ytdlpDownload(url, dir, onProgress) {
  const yt = require("../utils/ytdlp");
  const file = await yt.download(url, {
    dir, kind: /youtu/i.test(url) ? "youtube" : "other",
    format: "bv*[height<=720]+ba/b[height<=720]/b", maxBytes: MAX_BYTES,
    timeoutMs: 3 * 60 * 60 * 1000,
    onProgress: (p) => onProgress && onProgress(p.percent),
  });
  return { file, bytes: fs.statSync(file).size };
}

/** Cut a big video into playable parts of <= PART_MAX each (stream copy, no quality loss). */
async function splitVideo(file, size, dir) {
  let seconds = 0;
  try { const info = await kit.probe(file); seconds = info && info.seconds; } catch (_) {}
  const ext = path.extname(file) || ".mp4";
  if (seconds > 0) {
    const parts = Math.ceil(size / (PART_MAX * 0.9)); // 10 % headroom: cuts happen on key-frames
    const segTime = Math.floor(seconds / parts);
    const pattern = path.join(dir, "part_%03d" + ext);
    try {
      await kit.ff(["-y", "-i", file, "-map", "0:v?", "-map", "0:a?", "-c", "copy", "-f", "segment", "-segment_time", String(segTime), "-reset_timestamps", "1", ...(ext === ".mp4" ? ["-segment_format_options", "movflags=+faststart"] : []), pattern], 2 * 60 * 60 * 1000);
      const out = fs.readdirSync(dir).filter((f) => /^part_\d+/.test(f)).sort().map((f) => path.join(dir, f));
      if (out.length && out.every((f) => fs.statSync(f).size <= PART_MAX * 1.05)) {
        try { fs.unlinkSync(file); } catch (_) {}
        return { files: out, playable: true };
      }
      out.forEach((f) => { try { fs.unlinkSync(f); } catch (_) {} });
    } catch (e) { console.error("[movie] ffmpeg split failed:", e.message); }
  }
  // last resort: byte split (.001, .002 ... join with 7-Zip / "cat")
  const files = [];
  const fd = fs.openSync(file, "r");
  try {
    let pos = 0, i = 1;
    while (pos < size) {
      const out = path.join(dir, path.basename(file) + "." + String(i).padStart(3, "0"));
      await pipeline(fs.createReadStream(null, { fd, start: pos, end: Math.min(size, pos + PART_MAX) - 1, autoClose: false }), fs.createWriteStream(out));
      files.push(out); pos += PART_MAX; i++;
    }
  } finally { fs.closeSync(fd); }
  try { fs.unlinkSync(file); } catch (_) {}
  return { files, playable: false };
}

module.exports = {
  name: "movie",
  aliases: ["moviedl", "film", "mdl", "moviedownload"],
  description: "Download a movie of any size (2GB, 3GB, 5GB...). Usage: .movie <direct link> | .movie <movie name>",
  category: "download",
  async execute(sock, msg, args = []) {
    const jid = msg.key.remoteJid;
    const reply = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    const input = args.join(" ").trim();
    if (!input) {
      return reply(
        "🎬 *MOVIE DOWNLOADER*\n\n" +
        "• *.movie <direct link>* - any .mp4 / .mkv link or a video site link\n" +
        "• *.movie <movie name>* - searches the free movie library (archive.org)\n\n" +
        "✅ Any size: 2 GB, 3 GB, 5 GB ... (limit " + human(MAX_BYTES) + ")\n" +
        "📦 Movies over 2 GB are sent in playable parts (WhatsApp allows 2 GB per file).",
      );
    }
    if (busy) return reply("⏳ Another movie is downloading right now. Please wait until it is finished.");
    busy = true;
    const dir = kit.makeDir("movie");
    let status = null;
    let lastEdit = 0;
    const progress = async (text) => {
      const now = Date.now();
      if (now - lastEdit < 8000) return;
      lastEdit = now;
      try {
        if (status) await sock.sendMessage(jid, { text, edit: status.key });
        else status = await sock.sendMessage(jid, { text }, { quoted: msg });
      } catch (_) {}
    };
    try {
      try { await sock.sendMessage(jid, { react: { text: "⏳", key: msg.key } }); } catch (_) {}
      let title = "Movie", got = null;
      const isUrl = /^https?:\/\//i.test(input);
      if (isUrl) {
        lastEdit = 0; await progress("📥 Starting the download...");
        got = await directDownload(input, dir, (n, t) => progress("📥 Downloading: " + human(n) + (t ? " / " + human(t) + " (" + Math.floor((n / t) * 100) + "%)" : "")));
        if (!got) got = await ytdlpDownload(input, dir, (p) => progress("📥 Downloading: " + Math.floor(p) + "%"));
        title = safeName(got.name ? got.name.replace(VIDEO_EXT, "") : decodeURIComponent(path.basename(new URL(input).pathname)).replace(VIDEO_EXT, "") || "Movie");
      } else {
        lastEdit = 0; await progress("🔎 *" + input + "* تلاش کی جا رہی ہے...");
        let found = await searchYouTube(input);
        if (!found) {
          const a = await searchArchive(input);
          if (a) found = { source: "Archive.org", title: a.title, url: a.url, size: a.size, direct: true };
        }
        if (!found) throw new Error("\"" + input + "\" نام کی مکمل فلم نہیں ملی۔ نام کی اسپیلنگ چیک کریں، یا فلم کا لنک بھیجیں: .movie <link>");
        title = safeName(found.title);
        const info = "🎬 *" + found.title + "*\n\n🌐 *سورس:* " + found.source + (found.duration ? "\n⏱️ *دورانیہ:* " + found.duration : "") + (found.author ? "\n📺 *چینل:* " + found.author : "") + (found.views ? "\n👁️ *ویوز:* " + Number(found.views).toLocaleString("en-US") : "") + (found.size ? "\n📦 *سائز:* " + human(found.size) : "") + "\n\n📥 ڈاؤن لوڈ شروع ہو گیا ہے، تھوڑا انتظار کریں...\n\n> _MARCO X WAQAR MD_";
        try {
          if (found.thumb) await sock.sendMessage(jid, { image: { url: found.thumb }, caption: info }, { quoted: msg });
          else await reply(info);
        } catch (_) { await reply(info); }
        if (found.direct) got = await directDownload(found.url, dir, (n, t) => progress("🎬 *" + title + "*\n📥 " + human(n) + (t ? " / " + human(t) + " (" + Math.floor((n / t) * 100) + "%)" : "")));
        else got = await ytdlpDownload(found.url, dir, (p) => progress("🎬 *" + title + "*\n📥 ڈاؤن لوڈ: " + Math.floor(p) + "%"));
        if (!got) throw new Error("یہ فلم ڈاؤن لوڈ نہیں ہو سکی، دوبارہ کوشش کریں");
      }

      const size = fs.statSync(got.file).size;
      const ext = path.extname(got.file).toLowerCase() || ".mp4";
      let files = [got.file], playable = true;
      if (size > PART_MAX) {
        lastEdit = 0; await progress("✂️ Movie is " + human(size) + " - cutting it into parts of max 1.9 GB...");
        ({ files, playable } = await splitVideo(got.file, size, dir));
      }
      lastEdit = 0; await progress("📤 Sending " + (files.length > 1 ? files.length + " parts" : "the movie") + " (" + human(size) + ")...");
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const partTag = files.length > 1 ? " - Part " + (i + 1) + " of " + files.length : "";
        const fileName = playable ? title + partTag + path.extname(f) : path.basename(f).replace(/^movie/, title);
        await sock.sendMessage(jid, {
          document: { url: f },
          mimetype: playable ? mimeFor(path.extname(f).toLowerCase() || ext) : "application/octet-stream",
          fileName,
          caption: "🎬 *" + title + "*" + partTag + "\n📦 " + human(fs.statSync(f).size) + (i === 0 && !playable ? "\n\nℹ️ Join the parts with 7-Zip (open the .001 file) to play the movie." : "") + "\n\n> _MARCO X WAQAR MD_",
        }, { quoted: msg });
        try { fs.unlinkSync(f); } catch (_) {}
      }
      try { await sock.sendMessage(jid, { react: { text: "✅", key: msg.key } }); } catch (_) {}
    } catch (e) {
      console.error("[movie]", e && e.message);
      try { await sock.sendMessage(jid, { react: { text: "❌", key: msg.key } }); } catch (_) {}
      await reply("❌ فلم ڈاؤن لوڈ نہیں ہو سکی: " + ((e && e.message) || "unknown error"));
    } finally {
      busy = false;
      kit.rmDir(dir);
    }
  },
};
