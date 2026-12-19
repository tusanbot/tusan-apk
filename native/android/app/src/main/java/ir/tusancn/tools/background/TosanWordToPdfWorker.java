package ir.tusancn.tools.background;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.util.Xml;
import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import com.tom_roush.pdfbox.io.MemoryUsageSetting;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.pdmodel.PDPage;
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle;
import com.tom_roush.pdfbox.pdmodel.graphics.image.PDImageXObject;
import com.tom_roush.pdfbox.pdmodel.PDPageContentStream;
import org.xmlpull.v1.XmlPullParser;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public class TosanWordToPdfWorker extends Worker {
    private static final long MAX_INPUT = 100L * 1024 * 1024;
    private static final long MAX_UNCOMPRESSED = 200L * 1024 * 1024;
    private static final long MAX_OUTPUT = 100L * 1024 * 1024;
    private static final int MAX_DOCUMENT_TEXT_CHARS = 8 * 1024 * 1024;
    private static final int MAX_PARAGRAPH_CHARS = 250_000;
    private static final int MAX_BLOCKS = 50_000;
    private static final int MAX_TABLE_COLUMNS = 32;
    private static final int MAX_TABLE_CELL_CHARS = 100_000;
    private static final int PAGE_W = 1240, PAGE_H = 1754, MARGIN = 90;
    private static final String REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static final String WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    private static class Block {
        String text; String imagePath; List<String> tableCells; String fontFamily="Noto Sans Arabic"; int size; boolean bold; boolean italic; Layout.Alignment align; boolean pageBreak;
        Block(String text, int size, boolean bold, boolean italic, Layout.Alignment align) {
            this.text=text; this.size=size; this.bold=bold; this.italic=italic; this.align=align;
        }
        Block(String imagePath) { this.imagePath=imagePath; this.size=22; this.align=Layout.Alignment.ALIGN_CENTER; }
        Block(List<String> cells) { this.tableCells=new ArrayList<>(cells); this.size=11; this.align=Layout.Alignment.ALIGN_NORMAL; }
        static Block pageBreak() { Block b=new Block("",22,false,false,Layout.Alignment.ALIGN_NORMAL); b.pageBreak=true; return b; }
    }

    public TosanWordToPdfWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    @NonNull @Override public Result doWork() {
        String sourcePath=getInputData().getString("sourcePath");
        String outputName=getInputData().getString("outputName");
        String operationId=getInputData().getString("operationId");
        File partial=null;
        try {
            TosanForeground.start(this,getApplicationContext(),operationId,"تبدیل Word به PDF");
            if(sourcePath==null||outputName==null||operationId==null||
                !outputName.matches("[A-Za-z0-9._-]{1,120}")||!outputName.toLowerCase().endsWith(".pdf"))
                return failure("تنظیمات تبدیل Word به PDF معتبر نیست.");
            File root=getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir=new File(root,"background-inputs").getCanonicalFile();
            File source=new File(sourcePath).getCanonicalFile();
            if(!source.getPath().startsWith(inputDir.getPath()+File.separator)||!source.isFile()||
                source.length()<=0||source.length()>MAX_INPUT) return failure("فایل DOCX ورودی معتبر نیست یا از سقف ۱۰۰ مگابایت بیشتر است.");
            File outDir=new File(root,"background-results");
            if(!outDir.exists()&&!outDir.mkdirs()) return failure("ساخت پوشه خروجی ناموفق بود.");
            outDir=outDir.getCanonicalFile();
            File output=new File(outDir,outputName).getCanonicalFile();
            if(!output.getPath().startsWith(outDir.getPath()+File.separator)||output.exists()) return failure("نام فایل PDF خروجی نامعتبر یا تکراری است.");
            partial=new File(outDir,"."+operationId+".partial");
            List<Block> blocks=parseDocx(source);
            if(blocks.isEmpty()) return failure("متن یا محتوای قابل تبدیل در فایل DOCX پیدا نشد.");
            PDFBoxResourceLoader.init(getApplicationContext());
            try(PDDocument pdf=new PDDocument(MemoryUsageSetting.setupTempFileOnly())) {
                Bitmap page=Bitmap.createBitmap(PAGE_W,PAGE_H,Bitmap.Config.ARGB_8888);
                try {
                Canvas canvas=new Canvas(page); Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
                int y=MARGIN, completed=0, total=Math.max(1,blocks.size());
                boolean pageHasContent=false;
                canvas.drawColor(Color.WHITE);
                for(Block block:blocks) {
                    if(isStopped()) { if(!page.isRecycled())page.recycle(); return failure("عملیات لغو شد."); }
                    if(block.pageBreak) {
                        if(pageHasContent) addPage(pdf,page);
                        else if(!page.isRecycled()) page.recycle();
                        page=Bitmap.createBitmap(PAGE_W,PAGE_H,Bitmap.Config.ARGB_8888);
                        canvas=new Canvas(page); canvas.drawColor(Color.WHITE); y=MARGIN; pageHasContent=false; continue;
                    }
                    if(block.tableCells!=null) {
                        int nextY=drawTableRow(canvas,block.tableCells,y);
                        if(nextY<0) {
                            if(pageHasContent) addPage(pdf,page);
                            else if(!page.isRecycled()) page.recycle();
                            page=Bitmap.createBitmap(PAGE_W,PAGE_H,Bitmap.Config.ARGB_8888);
                            canvas=new Canvas(page); canvas.drawColor(Color.WHITE); y=MARGIN; pageHasContent=false;
                            nextY=drawTableRow(canvas,block.tableCells,y);
                            if(nextY<0) throw new Exception("DOCX table row exceeds printable page height");
                        }
                        y=nextY; pageHasContent=true;
                    } else if(block.imagePath!=null) {
                        Bitmap image=decodeImage(block.imagePath);
                        if(image!=null) {
                            try {
                                int maxW=PAGE_W-MARGIN*2, maxH=(PAGE_H-MARGIN*2)/2;
                                float scale=Math.min((float)maxW/image.getWidth(),(float)maxH/image.getHeight());
                                int w=Math.max(1,Math.round(image.getWidth()*scale)), h=Math.max(1,Math.round(image.getHeight()*scale));
                                if(y+h>PAGE_H-MARGIN) { if(pageHasContent) addPage(pdf,page); else if(!page.isRecycled()) page.recycle(); page=Bitmap.createBitmap(PAGE_W,PAGE_H,Bitmap.Config.ARGB_8888); canvas=new Canvas(page); canvas.drawColor(Color.WHITE); y=MARGIN; pageHasContent=false; }
                                Bitmap scaled=Bitmap.createScaledBitmap(image,w,h,true);
                                try {
                                    canvas.drawBitmap(scaled,(PAGE_W-w)/2f,y,paint); y+=h+24; pageHasContent=true;
                                } finally {
                                    if(scaled!=image && !scaled.isRecycled()) scaled.recycle();
                                }
                            } finally {
                                if(!image.isRecycled()) image.recycle();
                            }
                        }
                    } else if(block.text!=null&&!block.text.trim().isEmpty()) {
                        TextPaint tp=new TextPaint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
                        tp.setColor(Color.BLACK); tp.setTextSize(Math.max(22,Math.min(54,block.size*2.2f)));
                        int style=block.bold?(block.italic?Typeface.BOLD_ITALIC:Typeface.BOLD):(block.italic?Typeface.ITALIC:Typeface.NORMAL);
                        try { tp.setTypeface(Typeface.create(Typeface.createFromAsset(getApplicationContext().getAssets(),"fonts/NotoSansArabic.ttf"),style)); } catch (Exception fontError) { tp.setTypeface(Typeface.create("sans-serif",style)); }
                        int width=PAGE_W-MARGIN*2;
                        StaticLayout layout=StaticLayout.Builder.obtain(block.text,0,block.text.length(),tp,width)
                            .setAlignment(block.align==Layout.Alignment.ALIGN_CENTER?Layout.Alignment.ALIGN_CENTER:
                                block.align==Layout.Alignment.ALIGN_OPPOSITE?Layout.Alignment.ALIGN_OPPOSITE:Layout.Alignment.ALIGN_NORMAL)
                            .setIncludePad(true).setTextDirection(android.text.TextDirectionHeuristics.FIRSTSTRONG_RTL).build();
                        int line=0, lineCount=layout.getLineCount();
                        while(line<lineCount) {
                            int available=PAGE_H-MARGIN-y;
                            int firstLineHeight=layout.getLineBottom(line)-layout.getLineTop(line);
                            if(available<firstLineHeight) {
                                if(pageHasContent) addPage(pdf,page);
                                else if(!page.isRecycled()) page.recycle();
                                page=Bitmap.createBitmap(PAGE_W,PAGE_H,Bitmap.Config.ARGB_8888);
                                canvas=new Canvas(page); canvas.drawColor(Color.WHITE); y=MARGIN; pageHasContent=false;
                                available=PAGE_H-MARGIN-y;
                            }
                            int first=line;
                            while(line<lineCount && layout.getLineBottom(line)-layout.getLineTop(first)<=available) line++;
                            if(line==first) throw new Exception("DOCX paragraph line exceeds printable page height");
                            int top=layout.getLineTop(first), bottom=layout.getLineBottom(line-1);
                            canvas.save(); canvas.translate(MARGIN,y-top);
                            canvas.clipRect(0,top,width,bottom); layout.draw(canvas); canvas.restore();
                            y+=bottom-top; pageHasContent=true;
                            if(line<lineCount) {
                                addPage(pdf,page); page=Bitmap.createBitmap(PAGE_W,PAGE_H,Bitmap.Config.ARGB_8888);
                                canvas=new Canvas(page); canvas.drawColor(Color.WHITE); y=MARGIN; pageHasContent=false;
                            }
                        }
                        y+=18;
                    }
                    completed++;
                    if(completed%5==0||completed==total) setProgressAsync(new Data.Builder().putInt("progress",Math.min(95,completed*95/total)).build());
                }
                if(pageHasContent || pdf.getNumberOfPages()==0) addPage(pdf,page);
                else if(!page.isRecycled()) page.recycle();
                if(pdf.getNumberOfPages()<1||pdf.getNumberOfPages()>100) return failure("تعداد صفحات خروجی باید حداکثر ۱۰۰ صفحه باشد.");
                pdf.save(partial);
                } finally {
                    if(page!=null && !page.isRecycled()) page.recycle();
                }
            }
            if(isStopped()) return failure("عملیات لغو شد.");
            if(!partial.isFile()||partial.length()<=0||partial.length()>MAX_OUTPUT) return failure("حجم PDF خروجی خالی است یا از سقف ۱۰۰ مگابایت بیشتر شده است.");
            if(!TosanOperationStore.commitOutput(partial, output)) return failure("ثبت فایل PDF خروجی ناموفق بود.");
            TosanOperationStore.save(getApplicationContext(),operationId,"SUCCEEDED",100,null,output.getAbsolutePath(),outputName,"تبدیل Word به PDF");
            source.delete();
            setProgressAsync(new Data.Builder().putInt("progress",100).build());
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder().putString("outputPath",output.getAbsolutePath())
                .putString("outputName",outputName).putString("operationType","تبدیل Word به PDF").build());
        } catch(Exception error) {
            if(partial!=null) partial.delete();
            if(isStopped()) return failure("عملیات لغو شد.");
            if(error.getMessage()!=null && error.getMessage().contains("DOCX table row exceeds printable page height"))
                return failure("یکی از ردیف‌های جدول برای قرارگیری در یک صفحه بیش از حد بلند است؛ محتوای جدول را به چند ردیف کوتاه‌تر تقسیم کنید و دوباره تلاش کنید.");
            return failure("خواندن DOCX یا ساخت PDF ناموفق بود؛ فایل ممکن است خراب یا بیش از حد پیچیده باشد.");
        }
    }

    private List<Block> parseDocx(File source) throws Exception {
        List<Block> blocks=new ArrayList<>();
        try(ZipFile zip=new ZipFile(source)) {
            long expanded=0; int entries=0;
            Enumeration<? extends ZipEntry> all=zip.entries();
            while(all.hasMoreElements()) {
                ZipEntry e=all.nextElement(); entries++;
                if(entries>5000) throw new Exception("Too many DOCX entries");
                long size=e.getSize();
                if(size>0) {
                    if(size>MAX_UNCOMPRESSED-expanded) throw new Exception("DOCX expands beyond allowed size");
                    expanded+=size;
                }
            }
            Map<String,String> relations=new HashMap<>();
            ZipEntry relEntry=zip.getEntry("word/_rels/document.xml.rels");
            if(relEntry!=null) {
                XmlPullParser rel=Xml.newPullParser(); rel.setInput(zip.getInputStream(relEntry),"UTF-8");
                for(int event=rel.getEventType();event!=XmlPullParser.END_DOCUMENT;event=rel.next()) {
                    if(event==XmlPullParser.START_TAG&&"Relationship".equals(rel.getName())) {
                        if(relations.size()>=1000) throw new Exception("DOCX has too many relationships");
                        String id=rel.getAttributeValue(null,"Id"), target=rel.getAttributeValue(null,"Target");
                        if(id!=null&&target!=null&&id.length()<=128&&target.length()<=2048&&!target.contains(".."))
                            relations.put(id,"word/"+target.replace("\\","/"));
                    }
                }
            }
            ZipEntry document=zip.getEntry("word/document.xml");
            if(document==null) throw new Exception("DOCX document part missing");
            XmlPullParser parser=Xml.newPullParser(); parser.setInput(zip.getInputStream(document),"UTF-8");
            StringBuilder text=new StringBuilder(), cellText=new StringBuilder();
            List<String> rowCells=new ArrayList<>();
            int size=11; String fontFamily="Noto Sans Arabic"; Layout.Alignment align=Layout.Alignment.ALIGN_NORMAL;
            int totalTextChars=0;
            boolean bold=false,italic=false,inTable=false,inRow=false; int tableDepth=0;
            for(int event=parser.getEventType();event!=XmlPullParser.END_DOCUMENT;event=parser.next()) {
                if(event==XmlPullParser.START_TAG) {
                    String name=parser.getName();
                    if("tbl".equals(name)){inTable=true;tableDepth++;}
                    else if("tr".equals(name)&&tableDepth==1){rowCells.clear();inRow=true;}
                    else if("tc".equals(name)&&tableDepth==1){cellText.setLength(0);}
                    else if("p".equals(name)){text.setLength(0);size=11;fontFamily="Noto Sans Arabic";align=Layout.Alignment.ALIGN_NORMAL;bold=false;italic=false;}
                    else if("rFonts".equals(name)){fontFamily="Noto Sans Arabic";}
                    else if("jc".equals(name)) {
                        String v=parser.getAttributeValue(WORD_NS,"val");
                        if("center".equals(v)) align=Layout.Alignment.ALIGN_CENTER;
                        else if("left".equals(v)) align=Layout.Alignment.ALIGN_NORMAL;
                        else if("right".equals(v)||"both".equals(v)) align=Layout.Alignment.ALIGN_OPPOSITE;
                    } else if("sz".equals(name)) {
                        String v=parser.getAttributeValue(WORD_NS,"val"); try{size=Math.max(8,Math.min(26,Integer.parseInt(v)/2));}catch(Exception ignored){}
                    } else if("b".equals(name)) bold=true;
                    else if("i".equals(name)) italic=true;
                    else if("t".equals(name)) {
                        String value=parser.nextText();
                        if(value.length()>MAX_PARAGRAPH_CHARS-text.length())
                            throw new Exception("DOCX paragraph text exceeds the supported limit");
                        text.append(value);
                    }
                    else if("tab".equals(name)) {
                        if(text.length()>MAX_PARAGRAPH_CHARS-4)
                            throw new Exception("DOCX paragraph text exceeds the supported limit");
                        text.append("    ");
                    }
                    else if("br".equals(name)) {
                        String type=parser.getAttributeValue(WORD_NS,"type");
                        if("page".equals(type)) {
                            if(text.length()>0) blocks.add(new Block(text.toString(),size,bold,italic,align));
                            blocks.add(Block.pageBreak()); text.setLength(0);
                        } else {
                            if(text.length()>=MAX_PARAGRAPH_CHARS)
                                throw new Exception("DOCX paragraph text exceeds the supported limit");
                            text.append("\n");
                        }
                    } else if("blip".equals(name)) {
                        String rid=parser.getAttributeValue(REL_NS,"embed");
                        String target=relations.get(rid);
                        if(target!=null) {
                            if(target.startsWith("/")) target=target.substring(1);
                            else if(!target.startsWith("word/")) target="word/"+target;
                            if(zip.getEntry(target)!=null) {
                                if(inTable) {
                                    if(text.length()>MAX_PARAGRAPH_CHARS-6)
                                        throw new Exception("DOCX paragraph text exceeds the supported limit");
                                    text.append("[تصویر]");
                                } else {
                                    String before=text.toString().trim();
                                    if(!before.isEmpty()) {
                                        Block paragraph=new Block(before,size,bold,italic,align);
                                        paragraph.fontFamily=fontFamily; blocks.add(paragraph);
                                    }
                                    text.setLength(0); blocks.add(new Block(target));
                                }
                            }
                        }
                    } else if("pageBreakBefore".equals(name)) blocks.add(Block.pageBreak());
                } else if(event==XmlPullParser.END_TAG) {
                    String name=parser.getName();
                    if("p".equals(name)) {
                        String value=text.toString().trim();
                        if(!value.isEmpty()) {
                            totalTextChars+=value.length();
                            if(totalTextChars>MAX_DOCUMENT_TEXT_CHARS)
                                throw new Exception("DOCX text exceeds the supported document limit");
                            if(inTable) {
                                int separator=cellText.length()>0?1:0;
                                if(value.length()>MAX_TABLE_CELL_CHARS-cellText.length()-separator)
                                    throw new Exception("DOCX table cell text exceeds the supported limit");
                                if(separator>0) cellText.append("\n");
                                cellText.append(value);
                            } else {
                                Block paragraph=new Block(value,size,bold,italic,align);
                                paragraph.fontFamily=fontFamily; blocks.add(paragraph);
                            }
                        }
                    } else if("tc".equals(name)&&tableDepth==1) {
                        if(rowCells.size()>=MAX_TABLE_COLUMNS)
                            throw new Exception("DOCX table has too many columns");
                        rowCells.add(cellText.toString().trim());
                    } else if("tr".equals(name)&&tableDepth==1&&inRow) {
                        if(!rowCells.isEmpty()) blocks.add(new Block(rowCells));
                        inRow=false;
                    } else if("tbl".equals(name)){tableDepth=Math.max(0,tableDepth-1);if(tableDepth==0)inTable=false;}
                }
                if(blocks.size()>MAX_BLOCKS)
                    throw new Exception("DOCX contains too many content blocks");
            }
            // Preserve header/footer text even when precise page placement is unavailable.
            List<Block> headerBlocks=readHeaderFooterText(zip,"header");
            List<Block> footerBlocks=readHeaderFooterText(zip,"footer");
            blocks.addAll(0,headerBlocks);
            blocks.addAll(footerBlocks);
            if(blocks.size()>MAX_BLOCKS) throw new Exception("DOCX contains too many content blocks");
            // Decode image references later using the archive-relative path.
            for(Block b:blocks) if(b.imagePath!=null) b.imagePath=source.getAbsolutePath()+"#"+b.imagePath;
        }
        return blocks;
    }

    private List<Block> readHeaderFooterText(ZipFile zip,String partType) throws Exception {
        List<Block> result=new ArrayList<>();
        Enumeration<? extends ZipEntry> entries=zip.entries();
        while(entries.hasMoreElements()){
            ZipEntry entry=entries.nextElement(); String name=entry.getName();
            if(!name.matches("word/"+partType+"[0-9]+\\.xml"))continue;
            XmlPullParser parser=Xml.newPullParser(); parser.setInput(zip.getInputStream(entry),"UTF-8");
            StringBuilder paragraph=new StringBuilder();
            int totalChars=0;
            for(int event=parser.getEventType();event!=XmlPullParser.END_DOCUMENT;event=parser.next()){
                if(event==XmlPullParser.START_TAG&&"t".equals(parser.getName())){
                    String value=parser.nextText();
                    if(value.length()>MAX_PARAGRAPH_CHARS-paragraph.length())
                        throw new Exception("DOCX header/footer paragraph exceeds the supported limit");
                    paragraph.append(value);
                } else if(event==XmlPullParser.END_TAG&&"p".equals(parser.getName())){
                    String value=paragraph.toString().trim();
                    if(!value.isEmpty()){
                        totalChars+=value.length();
                        if(totalChars>MAX_DOCUMENT_TEXT_CHARS||result.size()>=MAX_BLOCKS)
                            throw new Exception("DOCX header/footer content exceeds the supported limit");
                        result.add(new Block((partType.equals("header")?"سربرگ: ":"پاصفحه: ")+value,9,false,false,Layout.Alignment.ALIGN_NORMAL));
                    }
                    paragraph.setLength(0);
                }
            }
        }
        return result;
    }
    private int drawTableRow(Canvas canvas,List<String> cells,int y) {
        int columns=Math.max(1,cells.size()), available=PAGE_W-MARGIN*2, cellWidth=available/columns, padding=12;
        TextPaint tp=new TextPaint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
        tp.setColor(Color.BLACK); tp.setTextSize(24); tp.setTypeface(Typeface.create("sans-serif",Typeface.NORMAL));
        List<StaticLayout> layouts=new ArrayList<>(); int rowHeight=48;
        for(String value:cells) {
            String content=value==null?"":value;
            StaticLayout layout=StaticLayout.Builder.obtain(content,0,content.length(),tp,Math.max(40,cellWidth-padding*2))
                .setAlignment(Layout.Alignment.ALIGN_NORMAL).setIncludePad(true)
                .setTextDirection(android.text.TextDirectionHeuristics.FIRSTSTRONG_RTL).build();
            layouts.add(layout); rowHeight=Math.max(rowHeight,layout.getHeight()+padding*2);
        }
        if(y+rowHeight>PAGE_H-MARGIN)return -1;
        Paint border=new Paint(Paint.ANTI_ALIAS_FLAG); border.setColor(Color.LTGRAY); border.setStyle(Paint.Style.STROKE); border.setStrokeWidth(2);
        Paint fill=new Paint(Paint.ANTI_ALIAS_FLAG); fill.setColor(Color.rgb(246,247,249));
        for(int i=0;i<columns;i++){
            int right=PAGE_W-MARGIN-i*cellWidth, left=(i==columns-1?MARGIN:right-cellWidth);
            canvas.drawRect(left,y,right,y+rowHeight,fill); canvas.drawRect(left,y,right,y+rowHeight,border);
            canvas.save(); canvas.translate(left+padding,y+padding); layouts.get(i).draw(canvas); canvas.restore();
        }
        return y+rowHeight+6;
    }
    private Bitmap decodeImage(String archivePath) {
        try {
            int split=archivePath.indexOf('#'); if(split<0)return null;
            String file=archivePath.substring(0,split), entryName=archivePath.substring(split+1);
            try(ZipFile zip=new ZipFile(file)) {
                ZipEntry entry=zip.getEntry(entryName); if(entry==null||entry.getSize()>20L*1024*1024)return null;
                BitmapFactory.Options bounds=new BitmapFactory.Options(); bounds.inJustDecodeBounds=true;
                try(InputStream in=zip.getInputStream(entry)){BitmapFactory.decodeStream(in,null,bounds);}
                if(bounds.outWidth<=0||bounds.outHeight<=0)return null;
                int sample=1;
                while(((long)bounds.outWidth/sample)*((long)bounds.outHeight/sample)>8_000_000L)sample*=2;
                BitmapFactory.Options options=new BitmapFactory.Options(); options.inSampleSize=sample;
                options.inPreferredConfig=Bitmap.Config.RGB_565;
                try(InputStream in=zip.getInputStream(entry)){return BitmapFactory.decodeStream(in,null,options);}
            }
        } catch(Exception ignored){return null;}
    }

    private void addPage(PDDocument pdf,Bitmap bitmap) throws Exception {
        if(bitmap==null)return;
        if(pdf.getNumberOfPages()>=100) { bitmap.recycle(); throw new Exception("PDF page limit exceeded"); }
        try(ByteArrayOutputStream bytes=new ByteArrayOutputStream()) {
            if(!bitmap.compress(Bitmap.CompressFormat.JPEG,88,bytes))throw new Exception("Page image encoding failed");
            PDPage page=new PDPage(PDRectangle.A4);pdf.addPage(page);
            PDImageXObject image=PDImageXObject.createFromByteArray(pdf,bytes.toByteArray(),"docx-page-"+pdf.getNumberOfPages()+".jpg");
            try(PDPageContentStream stream=new PDPageContentStream(pdf,page)){stream.drawImage(image,0,0,page.getMediaBox().getWidth(),page.getMediaBox().getHeight());}
        } finally { if(!bitmap.isRecycled()) bitmap.recycle(); }
    }

    private Result failure(String message) {
        String id=getInputData().getString("operationId"), source=getInputData().getString("sourcePath");
        TosanOperationStore.save(getApplicationContext(),id,isStopped()?"CANCELLED":"FAILED",0,message,null,null,"تبدیل Word به PDF");
        TosanOperationStore.cleanupPartial(getApplicationContext(),id);
        TosanOperationStore.deleteStagedInput(getApplicationContext(),source);
        return Result.failure(new Data.Builder().putString("error",message).build());
    }
}
