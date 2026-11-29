import { createHash, createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { inflateRawSync } from "node:zlib";

// Clash is licensed for self-hosting but not for redistribution in a public
// repo, so the official files are fetched unmodified at build time.
const FONTS = {
  "Clash Display": "clash-display",
  "Clash Grotesk": "clash-grotesk",
};
const FORMATS = ["woff2", "woff", "ttf"];
const OUT = "public/fonts";

const wanted = Object.keys(FONTS).flatMap((family) =>
  FORMATS.map((ext) => `${family}/${family.replace(" ", "")}-Variable.${ext}`),
);
const missing = wanted.filter((f) => !existsSync(join(OUT, f)));
if (missing.length === 0) process.exit(0);

function unzip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("not a zip file");
  const files = new Map();
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = buf.readUInt16LE(eocd + 10); i > 0; i--) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    const start =
      local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    files.set(name, () => (method === 8 ? inflateRawSync(raw) : raw));
  }
  return files;
}

async function fromFontshare(file) {
  const family = dirname(file);
  const zip = ((fromFontshare.cache ??= {})[family] ??= await fetch(
    `https://api.fontshare.com/v2/fonts/download/${FONTS[family]}`,
  ).then(async (res) => {
    if (!res.ok) throw new Error(`Fontshare ${res.status} for ${family}`);
    return unzip(Buffer.from(await res.arrayBuffer()));
  }));
  const ext = file.split(".").pop();
  const dir = ext === "ttf" ? "/Fonts/TTF/" : "/Fonts/WEB/fonts/";
  const entry = [...zip.keys()].find(
    (k) => k.includes(dir) && basename(k) === basename(file),
  );
  if (!entry) throw new Error(`${file} not found in Fontshare zip`);
  return zip.get(entry)();
}

const sha256 = (d) => createHash("sha256").update(d).digest("hex");
const hmac = (k, d) => createHmac("sha256", k).update(d).digest();

async function fromR2(file) {
  const {
    R2_ACCOUNT_ID: account,
    R2_ACCESS_KEY_ID: keyId,
    R2_SECRET_ACCESS_KEY: secret,
    R2_FONTS_BUCKET: bucket = "fonts",
  } = process.env;
  if (!account || !keyId || !secret) throw new Error("no R2 credentials set");

  const host = `${account}.r2.cloudflarestorage.com`;
  const path = `/${bucket}/${file.split("/").map(encodeURIComponent).join("/")}`;
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/auto/s3/aws4_request`;
  const payload = sha256("");
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const request = [
    "GET",
    path,
    "",
    `host:${host}\nx-amz-content-sha256:${payload}\nx-amz-date:${amzDate}\n`,
    signedHeaders,
    payload,
  ].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(request)].join(
    "\n",
  );
  let key = hmac(`AWS4${secret}`, day);
  for (const part of ["auto", "s3", "aws4_request"]) key = hmac(key, part);
  const signature = createHmac("sha256", key).update(toSign).digest("hex");

  const res = await fetch(`https://${host}${path}`, {
    headers: {
      "x-amz-content-sha256": payload,
      "x-amz-date": amzDate,
      authorization: `AWS4-HMAC-SHA256 Credential=${keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  });
  if (!res.ok) throw new Error(`R2 ${res.status} for ${file}`);
  return Buffer.from(await res.arrayBuffer());
}

for (const file of missing) {
  let data;
  try {
    data = await fromFontshare(file);
  } catch (fontshareError) {
    try {
      data = await fromR2(file);
    } catch (r2Error) {
      console.error(
        `Couldn't fetch ${file} (Fontshare: ${fontshareError.message}; R2: ${r2Error.message}).`,
      );
      process.exit(1);
    }
  }
  const dest = join(OUT, file);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, data);
  console.log(`fetched ${file}`);
}
