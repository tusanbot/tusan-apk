package ir.tusancn.tools.background;

import android.content.Context;
import androidx.annotation.NonNull;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.io.MemoryUsageSetting;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.File;
import java.io.IOException;

public class TosanPdfSplitWorker extends Worker {
    public TosanPdfSplitWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }
    @NonNull @Override public Result doWork() {
        String sourcePath=getInputData().getString("sourcePath"), outputName=getInputData().getString("outputName"), operationId=getInputData().getString("operationId");
        int from=getInputData().getInt("fromPage",0), to=getInputData().getInt("toPage",0);
        File partial=null;
        try {
            TosanForeground.start(this, getApplicationContext(), operationId, "تقسیم PDF");
            if(sourcePath==null||outputName==null||operationId==null||!outputName.matches("[A-Za-z0-9._-]{1,120}")||from<1||to<from||to-from>499) return failure("تنظیمات تقسیم PDF معتبر نیست.");
            File root=getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir=new File(root,"background-inputs").getCanonicalFile();
            File source=new File(sourcePath).getCanonicalFile();
            if(!source.getPath().startsWith(inputDir.getPath()+File.separator)||!source.isFile()||source.length()<=0||source.length()>1024L*1024*1024) return failure("فایل PDF ورودی معتبر نیست یا از سقف یک گیگابایت بیشتر است.");
            File dir=new File(root,"background-results"); if(!dir.exists()&&!dir.mkdirs()) return failure("ساخت پوشه خروجی ناموفق بود."); dir=dir.getCanonicalFile();
            File output=new File(dir,outputName).getCanonicalFile(); if(!output.getPath().startsWith(dir.getPath()+File.separator)) return failure("مسیر خروجی نامعتبر است.");
            partial=new File(dir,"."+operationId+".partial");
            PDFBoxResourceLoader.init(getApplicationContext());
            try(PDDocument input=PDDocument.load(source, MemoryUsageSetting.setupTempFileOnly()); PDDocument result=new PDDocument(MemoryUsageSetting.setupTempFileOnly())) {
                int total=input.getNumberOfPages(); if(to>total) { partial.delete(); return failure("بازه صفحات از تعداد صفحات PDF بیشتر است."); }
                int count=to-from+1;
                for(int page=from;page<=to;page++) {
                    if(isStopped()){partial.delete();return failure("عملیات لغو شد.");}
                    result.importPage(input.getPage(page-1));
                    setProgressAsync(new Data.Builder().putInt("progress",Math.min(95,(page-from+1)*95/count)).build());
                }
                result.save(partial);
            }
            if(isStopped()){partial.delete();return failure("عملیات لغو شد.");}
            if(!partial.isFile()||partial.length()<=0)return failure("ساخت فایل PDF خروجی ناموفق بود.");
            if(partial.length()>25L*1024*1024)return failure("حجم فایل خروجی از سقف ۲۵ مگابایت بیشتر شد.");
            if(output.exists()){partial.delete();return failure("فایل خروجی هم‌نام از قبل وجود دارد؛ نام دیگری انتخاب کنید.");}
            if(!partial.TosanOperationStore.commitOutput(partial, output))return failure("ثبت نهایی فایل خروجی ناموفق بود.");
            setProgressAsync(new Data.Builder().putInt("progress",100).build());
            TosanOperationStore.save(getApplicationContext(), operationId, "SUCCEEDED", 100, null, output.getAbsolutePath(), outputName, "تقسیم PDF");
            source.delete();
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder().putString("outputPath",output.getAbsolutePath()).putString("operationId",operationId).putString("outputName",outputName).putString("operationType","تقسیم PDF").build());
        } catch(IOException error) {
            if(partial!=null)partial.delete(); return failure("خواندن یا ذخیره PDF ناموفق بود؛ فایل ممکن است خراب یا رمزگذاری‌شده باشد.");
        } catch(Exception error) {
            if(partial!=null)partial.delete(); return failure("پردازش PDF با خطا مواجه شد.");
        }
    }
    private Result failure(String message){
        String id=getInputData().getString("operationId");
        String sourcePath=getInputData().getString("sourcePath");
        TosanOperationStore.save(getApplicationContext(),id,isStopped()?"CANCELLED":"FAILED",0,message,null,null,"تقسیم PDF");
        TosanOperationStore.cleanupPartial(getApplicationContext(),id);
        TosanOperationStore.deleteStagedInput(getApplicationContext(),sourcePath);
        return Result.failure(new Data.Builder().putString("error",message).build());
    }
}