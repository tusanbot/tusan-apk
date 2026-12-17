package ir.tusancn.tools.background;

import android.content.Context;
import androidx.annotation.NonNull;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.io.MemoryUsageSetting;
import com.tom_roush.pdfbox.text.PDFTextStripper;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public class TosanPdfToWordWorker extends Worker {
    private static final long MAX_INPUT = 1024L * 1024 * 1024;
    private static final long MAX_OUTPUT = 100L * 1024 * 1024;
    private static final long MAX_EXTRACTED_TEXT_BYTES = 8L * 1024 * 1024;
    private static final class BoundedTextWriter extends Writer {
        private final StringBuilder content = new StringBuilder();
        private final int maxChars;
        BoundedTextWriter(int maxChars) { this.maxChars = maxChars; }
        @Override public void write(char[] buffer, int offset, int length) throws IOException {
            if (length < 0 || length > maxChars - content.length())
                throw new IOException("Extracted PDF text exceeds the supported limit");
            content.append(buffer, offset, length);
        }
        @Override public void flush() {}
        @Override public void close() {}
        int length() { return content.length(); }
        @Override public String toString() { return content.toString(); }
    }

    public TosanPdfToWordWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    @NonNull @Override public Result doWork() {
        String sourcePath = getInputData().getString("sourcePath");
        String outputName = getInputData().getString("outputName");
        String operationId = getInputData().getString("operationId");
        String font = getInputData().getString("font");
        if (font == null) font = "";
        boolean pageBreaks = getInputData().getBoolean("pageBreaks", true);
        boolean preserveTables = getInputData().getBoolean("preserveTables", false);
        File partial = null;
        try {
            TosanForeground.start(this, getApplicationContext(), operationId, "تبدیل PDF به Word");
            if (sourcePath == null || outputName == null || operationId == null ||
                !outputName.matches("[A-Za-z0-9._-]{1,120}") ||
                !(font.isEmpty() || "Tahoma".equals(font) || "Arial".equals(font) || "B Nazanin".equals(font) ||
                  "B Titr".equals(font) || "B Mitra".equals(font) || "IRANSans".equals(font) ||
                  "Vazirmatn".equals(font) || "Markazi Text".equals(font) || "Estedad".equals(font) ||
                  "Sahel".equals(font) || "Shabnam".equals(font) || "Samim".equals(font) ||
                  "Parastoo".equals(font) || "Gandom".equals(font) || "Lalezar".equals(font) || "Tanha".equals(font))) {
                return failure("تنظیمات تبدیل PDF به Word معتبر نیست.");
            }
            File root = getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            File source = new File(sourcePath).getCanonicalFile();
            if (!source.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !source.isFile() || source.length() <= 0 || source.length() > MAX_INPUT) {
                return failure("فایل PDF ورودی معتبر نیست یا از سقف یک گیگابایت بیشتر است.");
            }
            File outputDir = new File(root, "background-results");
            if (!outputDir.exists() && !outputDir.mkdirs()) return failure("ساخت پوشه خروجی ناموفق بود.");
            outputDir = outputDir.getCanonicalFile();
            File output = new File(outputDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getPath() + File.separator) || output.exists())
                return failure("نام فایل Word خروجی نامعتبر یا تکراری است.");
            partial = new File(outputDir, "." + operationId + ".partial.docx");
            PDFBoxResourceLoader.init(getApplicationContext());
            List<String> pages = new ArrayList<>();
            long extractedTextBytes = 0;
            try (PDDocument pdf = PDDocument.load(source, MemoryUsageSetting.setupTempFileOnly())) {
                int count = pdf.getNumberOfPages();
                if (count < 1 || count > 300) return failure("تعداد صفحات PDF باید بین ۱ تا ۳۰۰ صفحه باشد.");
                PDFTextStripper stripper = new PDFTextStripper();
                stripper.setSortByPosition(true);
                stripper.setLineSeparator("\n");
                stripper.setWordSeparator(" ");
                stripper.setShouldSeparateByBeads(false);
                long extractedTextChars = 0;
                for (int page = 1; page <= count; page++) {
                    if (isStopped()) return failure("عملیات لغو شد.");
                    stripper.setStartPage(page); stripper.setEndPage(page);
                    long remainingChars = MAX_EXTRACTED_TEXT_BYTES - extractedTextChars;
                    if (remainingChars <= 0) {
                        return failure("حجم متن استخراج‌شده از سقف ۸ مگابایت بیشتر است؛ فایل را به چند بخش کوچک‌تر تقسیم کنید.");
                    }
                    BoundedTextWriter pageWriter = new BoundedTextWriter((int) remainingChars);
                    stripper.writeText(pdf, pageWriter);
                    extractedTextChars += pageWriter.length();
                    String text = normalize(pageWriter.toString());
                    extractedTextBytes += text.getBytes(StandardCharsets.UTF_8).length;
                    if (extractedTextBytes > MAX_EXTRACTED_TEXT_BYTES) {
                        return failure("حجم متن استخراج‌شده از سقف ۸ مگابایت بیشتر است؛ فایل را به چند بخش کوچک‌تر تقسیم کنید.");
                    }
                    pages.add(text);
                    setProgressAsync(new Data.Builder().putInt("progress", Math.min(95, page * 95 / count)).build());
                }
            }
            boolean hasText = false;
            for (String pageText : pages) if (pageText != null && !pageText.trim().isEmpty()) { hasText = true; break; }
            if (!hasText) return failure("این PDF متن قابل استخراج ندارد؛ برای فایل اسکن‌شده ابتدا ابزار OCR را اجرا کنید.");
            if (isStopped()) return failure("عملیات لغو شد.");
            writeDocx(partial, pages, font, pageBreaks, preserveTables);
            if (!partial.isFile() || partial.length() <= 0 || partial.length() > MAX_OUTPUT)
                return failure("حجم سند Word خروجی از سقف ۱۰۰ مگابایت بیشتر است یا فایل خالی است.");
            if (!TosanOperationStore.commitOutput(partial, output)) return failure("ثبت فایل Word خروجی ناموفق بود.");
            TosanOperationStore.save(getApplicationContext(), operationId, "SUCCEEDED", 100, null,
                output.getAbsolutePath(), outputName, "تبدیل PDF به Word");
            TosanOperationStore.saveProcessedPages(getApplicationContext(), operationId, pages.size());
            source.delete();
            setProgressAsync(new Data.Builder().putInt("progress", 100).build());
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder().putString("outputPath", output.getAbsolutePath())
                .putString("outputName", outputName).putString("operationType", "تبدیل PDF به Word")
                .putInt("processedPages", pages.size()).build());
        } catch (Exception error) {
            if (partial != null) partial.delete();
            if (isStopped()) return failure("عملیات لغو شد.");
            if (error.getMessage() != null && error.getMessage().contains("Extracted PDF text exceeds"))
                return failure("حجم متن استخراج‌شده از سقف ۸ مگابایت بیشتر است؛ فایل را به چند بخش کوچک‌تر تقسیم کنید.");
            return failure("خواندن PDF یا ساخت سند Word ناموفق بود؛ فایل ممکن است خراب، رمزگذاری‌شده یا فاقد متن قابل استخراج باشد.");
        }
    }

    private static String normalize(String text) {
        if (text == null) return "";
        // Preserve horizontal spacing: the optional table heuristic below relies on
        // repeated spaces or tab separators to distinguish columns. Collapsing them
        // here silently disabled table reconstruction before writeDocx could inspect it.
        return text.replace("\r\n", "\n").replace('\r', '\n')
            .replace('\u064a', '\u06cc').replace('\u0643', '\u06a9')
            .replace('\u00a0', ' ').trim();
    }

    private void writeDocx(File target, List<String> pages, String font, boolean pageBreaks, boolean tables) throws Exception {
        try (ZipOutputStream zip = new ZipOutputStream(new FileOutputStream(target))) {
            entry(zip, "[Content_Types].xml",
                "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>" +
                "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">" +
                "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>" +
                "<Default Extension=\"xml\" ContentType=\"application/xml\"/>" +
                "<Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/>" +
                "<Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/>" +
                "</Types>");
            entry(zip, "_rels/.rels",
                "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>" +
                "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">" +
                "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/>" +
                "</Relationships>");
            String defaultFont = font.isEmpty() ? "" : "<w:rFonts w:ascii=\"" + xml(font) +
                "\" w:hAnsi=\"" + xml(font) + "\" w:cs=\"" + xml(font) + "\"/>";
            entry(zip, "word/styles.xml",
                "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>" +
                "<w:styles xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\">" +
                "<w:docDefaults><w:rPrDefault><w:rPr>" + defaultFont +
                "<w:sz w:val=\"22\"/><w:szCs w:val=\"22\"/></w:rPr></w:rPrDefault></w:docDefaults>" +
                "</w:styles>");
            StringBuilder body = new StringBuilder();
            for (int p = 0; p < pages.size(); p++) {
                if (p > 0 && pageBreaks) body.append("<w:p><w:r><w:br w:type=\"page\"/></w:r></w:p>");
                String[] lines = pages.get(p).split("\\n");
                for (String line : lines) {
                    if (line.trim().isEmpty()) { body.append("<w:p/>"); continue; }
                    if (tables && looksLikeTableRow(line)) {
                        String[] cells = line.trim().split("\\t+|\\s{3,}");
                        if (cells.length >= 2 && cells.length <= 8) {
                            body.append("<w:tbl><w:tblPr><w:tblW w:w=\"5000\" w:type=\"pct\"/><w:bidiVisual/></w:tblPr><w:tblGrid>");
                            for (int i=0;i<cells.length;i++) body.append("<w:gridCol w:w=\"1800\"/>");
                            body.append("</w:tblGrid><w:tr>");
                            for (String cell : cells) body.append("<w:tc><w:tcPr/><w:p><w:pPr><w:bidi/><w:jc w:val=\"right\"/></w:pPr>").append(run(cell,font,false)).append("</w:p></w:tc>");
                            body.append("</w:tr></w:tbl>");
                        } else body.append(paragraph(line,font));
                    } else body.append(paragraph(line,font));
                }
            }
            body.append("<w:sectPr><w:pgSz w:w=\"11906\" w:h=\"16838\"/><w:pgMar w:top=\"1134\" w:right=\"1134\" w:bottom=\"1134\" w:left=\"1134\" w:header=\"567\" w:footer=\"567\" w:gutter=\"0\"/></w:sectPr>");
            entry(zip, "word/document.xml",
                "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>" +
                "<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body>" + body + "</w:body></w:document>");
            zip.finish();
        }
    }

    private String paragraph(String text, String font) {
        boolean heading = text.length() < 65 && (text.matches("(?iu)^ماده\\s+[۰-۹0-9]+.*") || text.startsWith("موضوع") || text.startsWith("فصل "));
        return "<w:p><w:pPr><w:bidi/><w:jc w:val=\"right\"/><w:spacing w:after=\"" +
            (heading ? "180" : "100") + "\"/></w:pPr>" + run(text,font,heading) + "</w:p>";
    }
    private String run(String text, String font, boolean bold) {
        String fontTag = font == null || font.isEmpty() ? "" : "<w:rFonts w:ascii=\"" + xml(font) + "\" w:hAnsi=\"" + xml(font) + "\" w:cs=\"" + xml(font) + "\"/>";
        return "<w:r><w:rPr>" + fontTag + "<w:rtl/><w:sz w:val=\"" + (bold ? "28" : "22") +
            "\"/><w:szCs w:val=\"" + (bold ? "28" : "22") + "\"/>" + (bold ? "<w:b/><w:bCs/>" : "") +
            "</w:rPr><w:t xml:space=\"preserve\">" + xml(text) + "</w:t></w:r>";
    }
    private boolean looksLikeTableRow(String line) { return line.contains("\t") || line.matches(".*\\S\\s{3,}\\S.*"); }
    private static String xml(String value) {
        return value.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")
            .replace("\"","&quot;").replace("'","&apos;");
    }
    private static void entry(ZipOutputStream zip, String name, String content) throws IOException {
        zip.putNextEntry(new ZipEntry(name)); zip.write(content.getBytes(StandardCharsets.UTF_8)); zip.closeEntry();
    }
    private Result failure(String message) {
        String id = getInputData().getString("operationId");
        String source = getInputData().getString("sourcePath");
        TosanOperationStore.save(getApplicationContext(), id, isStopped() ? "CANCELLED" : "FAILED", 0,
            message, null, null, "تبدیل PDF به Word");
        TosanOperationStore.cleanupPartial(getApplicationContext(), id);
        TosanOperationStore.deleteStagedInput(getApplicationContext(), source);
        return Result.failure(new Data.Builder().putString("error", message).build());
    }
}
