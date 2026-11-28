"use strict";
/**
 * videoKit - builds small MP4 videos with sound for the Islamic and Reaction commands.
 *  - urduVoice(text, lang)  -> mp3 Buffer (Google TTS, Urdu by default)
 *  - gifToVideo(gifUrl, audioBuf) -> mp4 Buffer (looped reaction GIF + voice)
 *  - imageToVideo(imgBuf, audioBuf) -> mp4 Buffer (picture with slow zoom + audio)
 *  - joinAudio([buf, buf]) -> mp3 Buffer
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const axios = require("axios");

function ffmpegBin() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try { const p = require("ffmpeg-static"); if (p && fs.existsSync(p)) return p; } catch (_) {}
  return "ffmpeg";
}
function ff(args, timeout = 120000) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegBin(), ["-hide_banner", "-loglevel", "error", "-y", ...args], { timeout, maxBuffer: 20 * 1024 * 1024 }, (err, _o, se) => {
      if (err) return reject(new Error(String(se || err.message).trim().slice(-200)));
      resolve();
    });
  });
}
function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mwvid-"));
}
function clean(dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }

async function getBuffer(url, timeout = 30000) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await axios.get(url, { responseType: "arraybuffer", timeout, headers: { "User-Agent": "MarcoXWaqarBot/1.0 (+whatsapp)" } });
      return Buffer.from(r.data);
    } catch (e) { last = e; await new Promise((r) => setTimeout(r, 700)); }
  }
  throw last;
}
async function getJson(url, timeout = 20000) {
  let last;
  for (let i = 0; i < 3; i++) {
    try { return (await axios.get(url, { timeout, headers: { "User-Agent": "MarcoXWaqarBot/1.0 (+whatsapp)" } })).data; }
    catch (e) { last = e; await new Promise((r) => setTimeout(r, 700)); }
  }
  throw last;
}

/** Text to speech. Long text is split automatically. */
async function urduVoice(text, lang = "ur") {
  const tts = require("google-tts-api");
  const clip = String(text || "").replace(/[*_~`>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 900);
  if (!clip) throw new Error("empty voice text");
  const parts = await tts.getAllAudioBase64(clip, { lang, slow: false, host: "https://translate.google.com", splitPunct: ",.،۔!?؟" });
  return Buffer.concat(parts.map((p) => Buffer.from(p.base64, "base64")));
}

async function joinAudio(bufs) {
  const list = bufs.filter((b) => b && b.length);
  if (list.length === 1) return list[0];
  const d = tmpDir();
  try {
    const ins = [];
    list.forEach((b, i) => { const f = path.join(d, i + ".mp3"); fs.writeFileSync(f, b); ins.push("-i", f); });
    const filter = list.map((_, i) => `[${i}:a]aresample=44100,aformat=channel_layouts=stereo[a${i}]`).join(";") + ";" + list.map((_, i) => `[a${i}]`).join("") + `concat=n=${list.length}:v=0:a=1[out]`;
    const out = path.join(d, "out.mp3");
    await ff([...ins, "-filter_complex", filter, "-map", "[out]", "-c:a", "libmp3lame", "-b:a", "128k", out]);
    return fs.readFileSync(out);
  } finally { clean(d); }
}

const VIDEO_OUT = ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart"];

/** Reaction GIF (looped) + voice. Video lasts as long as the voice (min 4s). */
async function gifToVideo(gifUrl, audioBuf) {
  const d = tmpDir();
  try {
    const g = path.join(d, "in.gif"), a = path.join(d, "a.mp3"), o = path.join(d, "o.mp4");
    fs.writeFileSync(g, await getBuffer(gifUrl));
    fs.writeFileSync(a, audioBuf);
    await ff(["-ignore_loop", "0", "-i", g, "-i", a,
      "-filter_complex", "[0:v]scale=480:-2:flags=lanczos,fps=20,format=yuv420p[v];[1:a]apad=pad_dur=1.5[aa]",
      "-map", "[v]", "-map", "[aa]", "-t", "30", "-shortest", ...VIDEO_OUT, o]);
    return fs.readFileSync(o);
  } finally { clean(d); }
}

/** Still picture with a slow zoom + audio. */
async function imageToVideo(imgBuf, audioBuf, maxSeconds = 90) {
  const d = tmpDir();
  try {
    const i = path.join(d, "in.jpg"), o = path.join(d, "o.mp4");
    let a = path.join(d, "a.mp3");
    fs.writeFileSync(i, imgBuf);
    if (typeof audioBuf === "string") a = audioBuf; // remote audio URL (ffmpeg streams it)
    else fs.writeFileSync(a, audioBuf);
    await ff(["-loop", "1", "-framerate", "15", "-i", i, "-i", a,
      "-filter_complex", "[0:v]scale=720:720:force_original_aspect_ratio=increase,crop=720:720,zoompan=z='min(zoom+0.0008,1.15)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=720x720:fps=15,format=yuv420p[v];[1:a]apad=pad_dur=1[aa]",
      "-map", "[v]", "-map", "[aa]", "-t", String(maxSeconds), "-shortest", ...VIDEO_OUT, o], 240000);
    return fs.readFileSync(o);
  } finally { clean(d); }
}

/** mp3 -> WhatsApp voice note (ogg/opus). Falls back to the mp3. */
async function toVoiceNote(buf) {
  const d = tmpDir();
  try {
    const a = path.join(d, "a.mp3"), o = path.join(d, "o.ogg");
    fs.writeFileSync(a, buf);
    await ff(["-i", a, "-vn", "-c:a", "libopus", "-b:a", "64k", "-ac", "1", "-ar", "48000", o]);
    return { audio: fs.readFileSync(o), mimetype: "audio/ogg; codecs=opus", ptt: true };
  } catch (_) {
    return { audio: buf, mimetype: "audio/mpeg", ptt: false };
  } finally { clean(d); }
}

function senderOf(msg) {
  return msg.key.participant || msg.key.participantAlt || msg.key.remoteJid;
}
function ctxInfo(msg) {
  const m = msg.message || {};
  for (const k of Object.keys(m)) if (m[k] && typeof m[k] === "object" && m[k].contextInfo) return m[k].contextInfo;
  return {};
}
/** The person a command is aimed at: @mention, else the replied-to person. */
function targetOf(msg) {
  const c = ctxInfo(msg);
  if (Array.isArray(c.mentionedJid) && c.mentionedJid.length) return c.mentionedJid[0];
  if (c.participant) return c.participant;
  return null;
}
const tag = (jid) => "@" + String(jid || "").split("@")[0].split(":")[0];

module.exports = { ff, getBuffer, getJson, urduVoice, joinAudio, gifToVideo, imageToVideo, toVoiceNote, senderOf, targetOf, tag };
