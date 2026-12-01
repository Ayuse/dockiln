import {
  PDFDocument,
  PDFObjectCopier,
  PDFName,
  PDFRawStream,
  PDFArray,
  decodePDFRawStream,
  degrees,
} from "pdf-lib";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
function keys(v, names) {
  return (
    v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).every((k) => names.includes(k))
  );
}
function string(v, max) {
  return typeof v === "string" && v.length > 0 && v.length <= max;
}
export function validateProcessing(p) {
  if (!keys(p, ["metadata", "watermark", "protection", "trimBlankEnd"]))
    throw Error("Invalid PDF processing options.");
  if (
    p.metadata !== undefined &&
    (!keys(p.metadata, ["title", "author", "subject", "creator"]) ||
      !Object.values(p.metadata).every((v) => string(v, 256)))
  )
    throw Error("Invalid PDF metadata.");
  if (p.trimBlankEnd !== undefined && typeof p.trimBlankEnd !== "boolean")
    throw Error("trimBlankEnd must be boolean.");
  if (p.protection !== undefined) {
    const v = p.protection;
    if (
      !keys(v, ["userPassword", "ownerPassword", "print", "copy", "modify"]) ||
      !string(v.ownerPassword, 100) ||
      Buffer.byteLength(v.ownerPassword) > 120 ||
      (v.userPassword !== undefined &&
        (typeof v.userPassword !== "string" ||
          Buffer.byteLength(v.userPassword) > 120 ||
          v.userPassword === v.ownerPassword)) ||
      ["print", "copy", "modify"].some(
        (k) => v[k] !== undefined && typeof v[k] !== "boolean",
      )
    )
      throw Error("Supply distinct passwords and boolean PDF permissions.");
  }
  if (p.watermark !== undefined) {
    const v = p.watermark;
    if (
      !keys(v, ["text", "image", "size", "opacity", "rotate", "position"]) ||
      (v.text === undefined) === (v.image === undefined) ||
      (v.text !== undefined &&
        (!string(v.text, 100) || !/^[ -~]+$/.test(v.text))) ||
      (v.image !== undefined &&
        (!string(v.image, 240000) ||
          !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(v.image))) ||
      !["center", "top-left", "bottom-right"].includes(
        v.position ?? "center",
      ) ||
      [
        ["size", 4, 256],
        ["opacity", 0, 1],
        ["rotate", -180, 180],
      ].some(
        ([k, min, max]) =>
          v[k] !== undefined &&
          (!Number.isFinite(v[k]) || v[k] < min || v[k] > max),
      )
    )
      throw Error("Invalid PDF watermark.");
    if (v.image?.startsWith("data:image/png;")) {
      const b = Buffer.from(v.image.split(",")[1], "base64");
      if (b.length < 33 || b.readUInt32BE(16) * b.readUInt32BE(20) > 2000000)
        throw Error("PNG watermark exceeds two megapixels.");
    }
  }
}
function blank(page) {
  if (page.node.Annots()?.size()) return false;
  const contents = page.node.Contents();
  if (!contents) return true;
  const streams =
    contents instanceof PDFArray
      ? contents.asArray().map((ref) => page.doc.context.lookup(ref))
      : [contents];
  // Only discard provably non-painting streams. A white image still counts as content.
  return streams.every(
    (s) =>
      s instanceof PDFRawStream &&
      Buffer.from(decodePDFRawStream(s).decode())
        .toString("latin1")
        .trim()
        .split(/\s+/)
        .every((t) => /^(?:q|Q|cm|[-.\d]+)?$/.test(t)),
  );
}
export async function processPdf(bytes, options, compress = false) {
  validateProcessing(options);
  if (options.metadata || options.watermark || options.trimBlankEnd) {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    if (doc.getPageCount() > 500)
      throw Error("PDF processing is limited to 500 pages.");
    if (options.trimBlankEnd) {
      while (doc.getPageCount() > 1 && blank(doc.getPages().at(-1)))
        doc.removePage(doc.getPageCount() - 1);
    }
    for (const [k, v] of Object.entries(options.metadata || {}))
      doc["set" + k[0].toUpperCase() + k.slice(1)](v);
    const w = options.watermark;
    if (w) {
      const img =
        w.image &&
        (await doc[
          w.image.startsWith("data:image/png;") ? "embedPng" : "embedJpg"
        ](Buffer.from(w.image.split(",")[1], "base64")));
      const font = !img && (await doc.embedFont("Helvetica"));
      const size = w.size ?? (img ? 96 : 32);
      const width = img ? size : font.widthOfTextAtSize(w.text, size),
        height = img ? (size * img.height) / img.width : size;
      for (const page of doc.getPages()) {
        const x =
          w.position === "top-left"
            ? 12
            : w.position === "bottom-right"
              ? page.getWidth() - width - 12
              : (page.getWidth() - width) / 2;
        const y =
          w.position === "top-left"
            ? page.getHeight() - height - 12
            : w.position === "bottom-right"
              ? 12
              : (page.getHeight() - height) / 2;
        const at = {
          x,
          y,
          opacity: w.opacity ?? 0.3,
          rotate: degrees(w.rotate ?? 0),
        };
        if (img) page.drawImage(img, { ...at, width, height });
        else page.drawText(w.text, { ...at, size, font });
      }
    }
    bytes = Buffer.from(await doc.save());
  }
  if (!compress && !options.protection) return bytes;
  const dir = await mkdtemp(join(tmpdir(), "dockiln-pdf-"));
  try {
    const job = {
      inputFile: join(dir, "input.pdf"),
      outputFile: join(dir, "output.pdf"),
    };
    if (compress)
      Object.assign(job, {
        objectStreams: "generate",
        recompressFlate: "",
        compressionLevel: "9",
      });
    const p = options.protection;
    if (p)
      job.encrypt = {
        userPassword: p.userPassword ?? "",
        ownerPassword: p.ownerPassword,
        "256bit": {
          print: p.print === false ? "none" : "full",
          extract: p.copy === false ? "n" : "y",
          modify: p.modify === false ? "none" : "all",
        },
      };
    await writeFile(job.inputFile, bytes, { mode: 0o600 });
    const config = join(dir, "job.json");
    await writeFile(config, JSON.stringify(job), { mode: 0o600 });
    await run("qpdf", ["--job-json-file=" + config], {
      timeout: 6000,
      maxBuffer: 16384,
    });
    const result = await readFile(job.outputFile);
    return !p && result.length > bytes.length ? bytes : result;
  } catch {
    throw Error("Unable to finalize PDF with qpdf.");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Keep the original page tree and link annotations. Replace only the painting
// instructions/resources on selected sheets preceding the first numbered band.
export async function suppressEarlyBands(banded, plain, startAt, ranges) {
  const doc = await PDFDocument.load(banded),
    other = await PDFDocument.load(plain);
  if (doc.getPageCount() !== other.getPageCount() || doc.getPageCount() > 500)
    throw Error("Print band layout exceeds page limits.");
  const selected = new Set();
  for (const r of (ranges || "").split(",").filter(Boolean)) {
    const [lo, hi] = r.split("-").map(Number);
    for (let i = lo; i <= (hi ?? lo); i++) selected.add(i);
  }
  const order = [...selected].sort((a, b) => a - b);
  const copier = PDFObjectCopier.for(other.context, doc.context);
  for (const [i, page] of doc.getPages().entries()) {
    if ((order[i] ?? i + 1) >= startAt) break;
    const from = other.getPage(i).node;
    for (const name of ["Contents", "Resources"]) {
      const key = PDFName.of(name),
        value = from.get(key);
      if (value) page.node.set(key, copier.copy(value));
      else page.node.delete(key);
    }
  }
  return doc.save();
}
