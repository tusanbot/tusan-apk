"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { checkToolFeatureAccess, consumeToolUsageBundle, createUsageOperationId, quotaErrorMessage } from "@/lib/subscription/usage";
import {
  AlignmentType, Document, HeadingLevel, Packer, Paragraph, Table, TableCell,
  TableRow, TextRun, WidthType
} from "docx";
import { saveOutputFile } from "@/lib/tool-history";
import { Capacitor } from "@capacitor/core";
import { backgroundOperations } from "@/lib/background/operations";
import { FileText, Loader2, Upload, Eye, Download, Crown } from "lucide-react";

type ExtractedSegment = { text: string; x: number; width: number; fontSize: number; bold: boolean; fontName: string };
type ExtractedLine = {
  text: string;
  y: number;
  x: number;
  fontSize: number;
  bold: boolean;
  fontName: string;
  segments: ExtractedSegment[];
};
type ExtractedPage = { number: number; lines: ExtractedLine[] };
type FontChoice = { label: string; family: string };

const fa = (n: number) => new Intl.NumberFormat("fa-IR").format(n);
const FONT_CHOICES: FontChoice[] = [
  { label: "وزیرمتن", family: "Vazirmatn" },
  { label: "مرکزی متن", family: "Markazi Text" },
  { label: "استعداد", family: "Estedad" },
  { label: "ساحل", family: "Sahel" },
  { label: "شبنم", family: "Shabnam" },
  { label: "صمیم", family: "Samim" },
  { label: "پرستو", family: "Parastoo" },
  { label: "گندم", family: "Gandom" },
  { label: "لاله‌زار", family: "Lalezar" },
  { label: "تنها", family: "Tanha" },

];

function normalizeText(value: string) {
  return fixRtlPairedPunctuation(value
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[\u064a]/g, "ی")
    .replace(/[\u0643]/g, "ک")
    .replace(/[\t\u00a0]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim());
}

// Some PDF generators expose paired punctuation in visual rather than logical
// order. Repair only clear RTL pairs; leave unmatched punctuation untouched.
function fixRtlPairedPunctuation(value: string) {
  return value
    .replace(/\)([^()\n]{1,100})\(/gu, "($1)")
    .replace(/\]([^\[\]\n]{1,100})\[/gu, "[$1]")
    .replace(/﴿([^﴿﴾\n]{1,100})﴾/gu, "﴿$1﴾");
}

// Keep numeric date tokens in left-to-right order inside RTL Word paragraphs.
function preserveLtrDateOrder(value: string) {
  return value.replace(
    /(^|[^\p{L}\p{N}])([0-9۰-۹٠-٩]{1,4}[./-][0-9۰-۹٠-٩]{1,2}[./-][0-9۰-۹٠-٩]{1,4})(?=$|[^\p{L}\p{N}])/gu,
    (_match, prefix: string, date: string) => prefix + "\u200e" + date + "\u200e"
  );
}

function isPersianLetter(value: string) {
  return /[\u0600-\u06ff]/u.test(value);
}

function lineFromItems(items: any[]): ExtractedLine | null {
  const valid = items.filter((item) => typeof item.str === "string" && item.str.length > 0);
  if (!valid.length) return null;

  // Preserve each PDF text run and its geometry. A gap must be substantial
  // before it becomes a word boundary; PDF font metrics often leave tiny
  // positive gaps between adjacent Persian glyph runs.
  const ordered = [...valid].sort((a, b) => Number(b.transform?.[4] ?? 0) - Number(a.transform?.[4] ?? 0));
  const segments: ExtractedSegment[] = ordered.map((item) => {
    const transform = item.transform ?? [];
    const size = Math.abs(Number(transform[3] ?? transform[0] ?? 10)) || 10;
    const fontName = String(item.fontName ?? "");
    return {
      text: String(item.str).replace(/[\t\u00a0]+/g, " "),
      x: Number(transform[4] ?? 0),
      width: Math.abs(Number(item.width ?? 0)),
      fontSize: size,
      bold: /bold|black|heavy|demi/i.test(fontName),
      fontName
    };
  });

  let text = "";
  let previous: ExtractedSegment | null = null;
  for (const segment of segments) {
    const raw = segment.text;
    if (!raw) continue;

    // PDF.js often emits a real word-space as a separate text item.
    // Preserve it rather than dropping it and guessing from glyph geometry.
    if (!raw.trim()) {
      if (text && !/\s$/u.test(text)) text += " ";
      previous = null;
      continue;
    }

    if (previous) {
      const gap = previous.x - (segment.x + segment.width);
      const fontSize = Math.max(6, Math.min(previous.fontSize, segment.fontSize));
      // Geometry is only a fallback when no explicit space item exists.
      const threshold = Math.max(3, fontSize * 0.32);
      const punctuation = /^[،؛:!؟,.%)\]}»]/u.test(raw);
      const openingPunctuation = /[(\[{«]$/u.test(text);
      const hasExistingSpace = /\s$/u.test(text) || /^\s/u.test(raw);
      if (gap > threshold && !punctuation && !openingPunctuation && !hasExistingSpace) text += " ";
    }
    text += raw;
    previous = segment;
  }

  const sizes = segments.map((segment) => segment.fontSize).filter((n) => n > 0);
  const first = valid[0];
  return {
    text: normalizeText(text),
    y: Number(first.transform?.[5] ?? 0),
    x: Math.min(...segments.map((segment) => segment.x)),
    fontSize: sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 10,
    bold: segments.some((segment) => segment.bold),
    fontName: segments[0]?.fontName ?? "",
    segments
  };
}

// Collapse adjacent PDF.js text runs into visual cells. The threshold is
// deliberately larger than a normal word gap so table columns stay separate.
function getLineCells(line: ExtractedLine): ExtractedSegment[] {
  const cells: ExtractedSegment[] = [];
  let current: ExtractedSegment | null = null;
  const finishCurrent = () => {
    if (current) cells.push({ ...current, text: normalizeText(current.text) });
  };

  for (const segment of line.segments) {
    if (!current) {
      current = { ...segment };
      continue;
    }

    const gap = Number(current.x) - (Number(segment.x) + Number(segment.width));
    const threshold = Math.max(8, Math.min(current.fontSize, segment.fontSize) * 1.15);
    if (gap > threshold) {
      finishCurrent();
      current = { ...segment };
      continue;
    }

    // Keep explicit PDF whitespace. Only infer a separator for a clearly
    // measurable gap when PDF.js did not emit a separate whitespace item.
    const hasExplicitSpace: boolean = /\s$/u.test(current.text) || /^\s/u.test(segment.text);
    const inferredSpace: string = !hasExplicitSpace && gap > Math.max(3.5, segment.fontSize * 0.34) ? " " : "";
    current = {
      ...current,
      text: current.text + inferredSpace + segment.text,
      x: Math.min(current.x, segment.x),
      width: Math.max(current.x + current.width, segment.x + segment.width) - Math.min(current.x, segment.x),
      fontSize: (current.fontSize + segment.fontSize) / 2,
      bold: current.bold || segment.bold
    };
  }

  finishCurrent();
  return cells;
}
function detectTableRows(lines: ExtractedLine[]) {
  const rows = lines.map((line) => ({ line, cells: getLineCells(line) }));
  const candidates: typeof rows = [];
  for (let i = 0; i < rows.length;) {
    if (rows[i].cells.length < 3) { i++; continue; }
    let j = i;
    while (
      j < rows.length &&
      rows[j].cells.length >= 3 &&
      Math.abs(rows[j].cells.length - rows[i].cells.length) <= 1
    ) j++;
    if (j - i >= 2) candidates.push(...rows.slice(i, j));
    i = Math.max(j, i + 1);
  }
  return candidates;
}
async function extractPdf(file: File, onProgress: (value: number, message: string) => void) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: ExtractedPage[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    onProgress(Math.round((pageNumber - 1) / pdf.numPages * 100), "در حال تحلیل صفحه " + fa(pageNumber) + " از " + fa(pdf.numPages));
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent({ includeMarkedContent: false });
    const raw = content.items.filter((item: any) => typeof item.str === "string" && item.str.length > 0) as any[];
    const buckets: any[][] = [];
    for (const item of raw) {
      const y = Number(item.transform?.[5] ?? 0);
      const size = Math.max(6, Math.abs(Number(item.transform?.[0] ?? 10)));
      let bucket = buckets.find((group) => Math.abs(Number(group[0].transform?.[5] ?? 0) - y) <= Math.max(2, size * 0.28));
      if (!bucket) { bucket = []; buckets.push(bucket); }
      bucket.push(item);
    }
    const lines = buckets.map(lineFromItems).filter((line): line is ExtractedLine => Boolean(line?.text));
    lines.sort((a, b) => b.y - a.y || b.x - a.x);
    pages.push({ number: pageNumber, lines });
    page.cleanup();
    onProgress(Math.round(pageNumber / pdf.numPages * 100), "تحلیل صفحه " + fa(pageNumber) + " انجام شد");
  }
  await pdf.destroy();
  return pages;
}

function isLikelyHeading(line: ExtractedLine, bodySize: number) {
  return line.bold || line.fontSize >= bodySize * 1.22 || (line.text.length < 65 && /^(ماده\s+[۰-۹0-9]+|بسمه|موضوع|پیوست|فصل\s+)/u.test(line.text));
}

function buildDocx(pages: ExtractedPage[], font: string, pageBreaks: boolean, preserveTables: boolean) {
  const children: (Paragraph | Table)[] = [];
  const allLines = pages.flatMap((page) => page.lines);
  const bodySizes = allLines.map((line) => line.fontSize).sort((a, b) => a - b);
  const bodySize = bodySizes[Math.floor(bodySizes.length / 2)] || 10;

  for (const page of pages) {
    if (page.number > 1 && pageBreaks) children.push(new Paragraph({ pageBreakBefore: true, children: [new TextRun("")] }));
    children.push(new Paragraph({
      bidirectional: true, alignment: AlignmentType.RIGHT,
      heading: HeadingLevel.HEADING_2,
      children: [new TextRun({ text: "صفحه " + fa(page.number), bold: true, ...(font ? { font: { name: font } } : {}), size: 28 })]
    }));

    // Detect actual rows and reconstruct Word table cells from geometry.
    const tableRows = detectTableRows(page.lines);
    const tableStart = new Map<number, ExtractedSegment[]>();
    for (const row of tableRows) tableStart.set(page.lines.indexOf(row.line), row.cells);

    let index = 0;
    while (index < page.lines.length) {
      const cells = tableStart.get(index);
      if (preserveTables && cells) {
        const wordRows: TableRow[] = [];
        let wordColumnCount = 1;
        while (index < page.lines.length) {
          const rowCells = tableStart.get(index);
          if (!rowCells) break;
          wordColumnCount = Math.max(wordColumnCount, rowCells.length);
          wordRows.push(new TableRow({
            children: rowCells.map((cell) => new TableCell({
              width: { size: 100 / Math.max(1, rowCells.length), type: WidthType.PERCENTAGE },
              children: [new Paragraph({
                bidirectional: true,
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({
                  text: preserveLtrDateOrder(normalizeText(cell.text)),
                  ...(font ? { font: { name: font } } : {}),
                  size: Math.max(18, Math.min(28, Math.round(cell.fontSize * 2))),
                  bold: cell.bold
                })]
              })]
            }))
          }));
          index++;
        }
        children.push(new Table({
          rows: wordRows,
          width: { size: 100, type: WidthType.PERCENTAGE },
          columnWidths: Array(wordColumnCount).fill(100 / wordColumnCount)
        }));
        continue;
      }

      const line = page.lines[index];
      const heading = isLikelyHeading(line, bodySize);
      const large = line.fontSize >= bodySize * 1.35;
      children.push(new Paragraph({
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        spacing: { after: heading ? 160 : 90, before: heading ? 100 : 0 },
        keepNext: heading,
        children: [new TextRun({
          text: preserveLtrDateOrder(line.text),
          ...(font ? { font: { name: font } } : {}),
          size: Math.max(18, Math.min(36, Math.round(line.fontSize * 2))),
          bold: heading || line.bold || large
        })]
      }));
      index++;
    }
  }
  return new Document({ sections: [{ properties: {}, children }] });
}

export default function PdfToWordWorkspace() {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<ExtractedPage[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [font, setFont] = useState("");
  const [includePageBreaks, setIncludePageBreaks] = useState(true);
  const [preserveTables, setPreserveTables] = useState(false);
  const [previewPage, setPreviewPage] = useState(0);
  const quotaOperation = useRef({ signature: "", id: "" });


  const totalLines = useMemo(() => pages.reduce((sum, page) => sum + page.lines.length, 0), [pages]);

  async function ensureRequestedFeatures() {
    if (font) {
      const access = await checkToolFeatureAccess("pdf-to-word.font_controls");
      if (!access.allowed) throw new Error(quotaErrorMessage(access, "انتخاب فونت اختصاصی"));
    }
    if (preserveTables) {
      const access = await checkToolFeatureAccess("pdf-to-word.table_reconstruction");
      if (!access.allowed) throw new Error(quotaErrorMessage(access, "بازسازی جدول‌ها"));
    }
  }

  async function analyze() {
    if (!file) return;
    setBusy(true); setError(""); setMessage(""); setPages([]); setProgress(0);
    try {
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
        const staged = await backgroundOperations.stageFile(file);
        try {
          const baseName = file.name.replace(/\.pdf$/i, "") || "document";
          const operation = await backgroundOperations.enqueuePdfToWord({
            sourcePath: staged.sourcePath,
            outputName: baseName + "-" + Date.now() + ".docx",
            font,
            pageBreaks: includePageBreaks,
            preserveTables
          });
          const requiredFeatures = [
            ...(font ? ["pdf-to-word.font_controls"] : []),
            ...(preserveTables ? ["pdf-to-word.table_reconstruction"] : []),
          ];
          if (requiredFeatures.length) localStorage.setItem("tusan-operation-required-features:" + operation.id, JSON.stringify(requiredFeatures));
        } catch (cause) {
          await backgroundOperations.deleteStagedFile(staged.sourcePath).catch(() => undefined);
          throw cause;
        }
        setMessage("تبدیل PDF به Word در صف عملیات پس‌زمینه ثبت شد. می‌توانید از این صفحه خارج شوید؛ پس از تکمیل، فایل DOCX در پنل عملیات پس‌زمینه قابل دریافت است.");
        return;
      }
      const extracted = await extractPdf(file, (value, label) => { setProgress(value); setMessage(label); });
      setPages(extracted);
      setPreviewPage(0);
      setMessage("استخراج انجام شد. متن را بررسی کنید؛ سپس فایل Word را بسازید.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "خواندن PDF ناموفق بود.");
      setMessage("");
    } finally { setBusy(false); }
  }

  async function downloadWord() {
    if (!pages.length) return;
    setBusy(true); setError(""); setMessage("در حال ساخت سند Word...");
    try {
      await ensureRequestedFeatures();
      const doc = buildDocx(pages, font, includePageBreaks, preserveTables);
      const blob = await Packer.toBlob(doc);
      const signature = JSON.stringify({ file: file ? [file.name, file.size, file.lastModified] : null, pages: pages.length });
      if (quotaOperation.current.signature !== signature) quotaOperation.current = { signature, id: createUsageOperationId() };
      const quota = await consumeToolUsageBundle("pdf-to-word", [
        { metricCode: "files", units: 1 },
        { metricCode: "pages", units: pages.length },
      ], quotaOperation.current.id);
      if (!quota.allowed) {
        quotaOperation.current = { signature: "", id: "" };
        setError(quotaErrorMessage(quota, "تبدیل PDF به Word"));
        setMessage("");
        return;
      }
      const saved = await saveOutputFile({ toolId: "pdf-to-word", toolTitle: "تبدیل PDF به Word", fileName: (file?.name.replace(/\.pdf$/i, "") || "document") + ".docx", blob });
      quotaOperation.current = { signature: "", id: "" };
      setMessage(saved.message + " مسیر ذخیره‌سازی: " + saved.location + " برای نمایش دقیق فونت انتخابی، همان فونت باید روی دستگاه مقصد نصب باشد.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ساخت فایل Word ناموفق بود.");
      setMessage("");
    } finally { setBusy(false); }
  }

  return (
    <main dir="rtl" className="mx-auto min-h-screen max-w-4xl px-4 py-8">
      <header className="mb-6 rounded-3xl bg-[#082337] p-4 text-white sm:p-6">
        <div className="flex items-center gap-3"><Link href="/tools" aria-label="بازگشت به ابزارها" className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10"><ArrowRight size={18}/></Link><span className="text-2xl">📄</span><h1 className="text-xl font-black">تبدیل PDF به Word</h1></div>
        <p className="mt-2 text-sm leading-7 text-slate-300">استخراج متن، حفظ جهت راست‌به‌چپ و ساخت سند DOCX؛ در Android تبدیل در پس‌زمینه ادامه پیدا می‌کند.</p>
      </header>
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] p-5 text-center">
          <Upload size={28} />
          <strong className="mt-2">{file ? file.name : "انتخاب فایل PDF"}</strong>
          <span className="mt-1 text-xs text-[var(--text-muted)]">PDF متنی؛ برای اسکن تصویری ابتدا OCR انجام دهید</span>
          <input type="file" accept="application/pdf,.pdf" className="hidden" disabled={busy} onChange={(event) => {
            setFile(event.target.files?.[0] ?? null); setPages([]); setMessage(""); setError("");
          }} />
        </label>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold">
            <span className="mb-2 flex items-center gap-2">فونت سند Word <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[10px] font-black text-amber-800"><Crown size={12}/> پلاس</span></span>
            <select className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" value={font} onChange={(event) => setFont(event.target.value)} disabled={busy}>
              <option value="">پیش‌فرض Word · رایگان</option>
              {FONT_CHOICES.map((choice) => <option key={choice.family} value={choice.family}>{choice.label} · پلاس</option>)}
            </select>
          </label>
          <div className="flex flex-col justify-end gap-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={includePageBreaks} onChange={(event) => setIncludePageBreaks(event.target.checked)} disabled={busy} />شروع هر صفحه PDF در صفحه جدید</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={preserveTables} onChange={(event) => setPreserveTables(event.target.checked)} disabled={busy} />تشخیص و ساخت جدول در Word <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[10px] font-black text-amber-800"><Crown size={12}/> پلاس</span></label>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs leading-6">
          تحلیل و پیش‌نمایش متن و خروجی با فونت پیش‌فرض Word برای همه کاربران رایگان است. فقط انتخاب فونت اختصاصی و بازسازی جدول به توسن پلاس نیاز دارد؛ گزینه «پیش‌فرض Word» را برای دریافت رایگان انتخاب کنید.
        </div>
        <button type="button" disabled={!file || busy} onClick={() => void analyze()} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 font-black text-white disabled:opacity-50">
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Eye size={18} />}{Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android" ? "شروع تبدیل PDF به Word در پس‌زمینه" : "تحلیل PDF و نمایش پیش‌نمایش"}
        </button>
        {busy && <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"><div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{ width: progress + "%" }} /></div>}

        {pages.length > 0 && (
          <section className="mt-6 border-t border-[var(--border)] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="text-lg font-black">پیش‌نمایش متن استخراج‌شده</h2><p className="mt-1 text-xs text-[var(--text-muted)]">{fa(pages.length)} صفحه · {fa(totalLines)} خط</p></div>
              <select aria-label="انتخاب صفحه پیش‌نمایش" className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3" value={previewPage} onChange={(event) => setPreviewPage(Number(event.target.value))}>
                {pages.map((page, index) => <option key={page.number} value={index}>صفحه {fa(page.number)}</option>)}
              </select>
            </div>
            <div className="mt-3 max-h-[34rem] overflow-auto rounded-2xl border border-[var(--border)] bg-white p-4 text-slate-900">
              <div className="mb-3 border-b border-slate-200 pb-2 text-sm font-bold">صفحه {fa(pages[previewPage]?.number ?? 1)}</div>
              <div className="space-y-2" dir="rtl">
                {pages[previewPage]?.lines.map((line, index) => (
                  <p key={index} className="whitespace-pre-wrap text-sm leading-8" style={{ fontWeight: line.bold ? 700 : 400, fontSize: Math.max(12, Math.min(22, line.fontSize + 2)) }}>
                    {line.text}
                  </p>
                ))}
              </div>
            </div>
            <p className="mt-2 text-xs leading-6 text-[var(--text-muted)]">پیش‌نمایش برای بررسی ترتیب متن و فاصله‌هاست. تشخیص جدول و قالب‌بندی بر اساس ساختار قابل بازیابی PDF انجام می‌شود و ممکن است به بازبینی نیاز داشته باشد.</p>
            <button type="button" disabled={busy} onClick={() => void downloadWord()} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#087a60] px-4 font-black text-white disabled:opacity-50">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}ساخت و دریافت فایل Word
            </button>
          </section>
        )}
        {message && <p aria-live="polite" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm leading-7 text-emerald-900">{message}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-800">{error}</p>}
        <p className="mt-5 text-xs leading-6 text-[var(--text-muted)]">استخراج و ساخت فایل روی دستگاه انجام می‌شود. بازسازی دقیق تصاویر، نمودارها و جدول‌های پیچیده تضمین‌شده نیست. فونت انتخابی باید در دستگاهی که فایل Word در آن باز می‌شود نصب باشد.</p>
      </section>
    </main>
  );
}
