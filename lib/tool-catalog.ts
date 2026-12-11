export type ToolMode =
  | "percentage" | "loan" | "unit" | "average" | "age" | "text" | "invoice"
  | "planner" | "resume" | "image" | "qr" | "file" | "ai" | "calculator";

export type ToolEntry = {
  id: string; title: string; description: string; icon: string; href: string;
  mode: ToolMode; online: boolean; group: string; status: "ready" | "integration" | "disabled"; disabledReason?: string; visible?: boolean;
};

export const toolCatalog: ToolEntry[] = [
  { id:"calculator-hub",title:"ماشین‌حساب جامع",description:"پنج ابزار محاسباتی در یک محیط: درصد، اقساط وام، تبدیل واحد، معدل و سن",icon:"🧮",href:"/tools/calculator",mode:"calculator",online:false,group:"محاسبات",status:"ready" },
  { id:"percentage-calculator",title:"محاسبه درصد",description:"درصد یک عدد، سهم درصدی، درصد تغییر و اختلاف دو عدد",icon:"％",href:"/tools/percentage-calculator",mode:"percentage",online:false,group:"محاسبات",status:"ready" ,visible:false },
  { id:"loan-calculator",title:"محاسبه اقساط وام",description:"قسط ماهانه، سود کل و جدول بازپرداخت وام",icon:"💳",href:"/tools/loan-calculator",mode:"loan",online:false,group:"محاسبات",status:"ready" ,visible:false },
  { id:"unit-converter",title:"تبدیل واحد",description:"تبدیل طول، وزن، دما، حجم، مساحت، سرعت، زمان و داده",icon:"⇄",href:"/tools/unit-converter",mode:"unit",online:false,group:"محاسبات",status:"ready" ,visible:false },
  { id:"average-calculator",title:"محاسبه معدل",description:"محاسبه معدل وزنی بر اساس نمره و تعداد واحد",icon:"🎓",href:"/tools/average-calculator",mode:"average",online:false,group:"محاسبات",status:"ready" ,visible:false },
  { id:"age-calculator",title:"محاسبه سن",description:"محاسبه فاصله زمانی بین تاریخ تولد و امروز",icon:"🎂",href:"/tools/age-calculator",mode:"age",online:false,group:"محاسبات",status:"ready" ,visible:false },
  { id:"qr-code-generator",title:"ساخت QR Code",description:"تبدیل متن و لینک به کد QR قابل ذخیره",icon:"▦",href:"/tools/qr-code-generator",mode:"qr",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"invoice-builder",title:"فاکتورساز",description:"ساخت فاکتور، محاسبه جمع اقلام و چاپ یا ذخیره PDF",icon:"🧾",href:"/tools/invoice",mode:"invoice",online:false,group:"اسناد و فرم‌ها",status:"ready" },
  { id:"resume-builder",title:"رزومه‌ساز",description:"ساخت رزومه با اطلاعات تماس، تحصیلات، مهارت و سوابق",icon:"📋",href:"/tools/resume-builder",mode:"resume",online:false,group:"اسناد و فرم‌ها",status:"ready" },
  { id:"student-council-poster",title:"پوستر انتخابات شورای دانش‌آموزی",description:"ساخت پوستر ساده و آماده چاپ با مشخصات نامزد",icon:"🗳️",href:"/tools/student-council-poster",mode:"resume",online:false,group:"اسناد و فرم‌ها",status:"ready" },
  { id:"weekly-study-plan",title:"برنامه درس هفتگی",description:"تنظیم برنامه هفتگی مطالعه و چاپ آن",icon:"📚",href:"/tools/weekly-study-plan",mode:"planner",online:false,group:"اسناد و فرم‌ها",status:"ready" },
  { id:"cybercafe-form-builder",title:"فرم‌ساز کافی‌نت",description:"ساخت فرم اطلاعات مشتری و چاپ یا کپی پاسخ‌ها",icon:"📝",href:"/tools/form-builder",mode:"planner",online:false,group:"اسناد و فرم‌ها",status:"ready" },
  { id:"pdf-manager",title:"مدیریت PDF",description:"مرکز دسترسی به ابزارهای ادغام، تقسیم و تبدیل PDF",icon:"🗂️",href:"/tools/pdf-manager",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"pdf-merge",title:"ادغام PDF",description:"ترکیب چند فایل PDF در یک سند",icon:"🔗",href:"/tools/pdf-manager/merge-pdf",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"pdf-split",title:"تقسیم PDF",description:"استخراج صفحات یا بازه صفحات از PDF",icon:"✂️",href:"/tools/pdf-manager/split-pdf",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"pdf-compress",title:"کاهش حجم PDF",description:"بهینه‌سازی و کاهش حجم فایل PDF",icon:"🗜️",href:"/tools/pdf-manager/compress-pdf",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"image-to-pdf",title:"عکس به PDF",description:"تبدیل چند تصویر به یک فایل PDF",icon:"🖼️",href:"/tools/pdf-manager/image-to-pdf",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"pdf-to-image",title:"PDF به عکس",description:"تبدیل صفحات PDF به تصویر",icon:"🖼️",href:"/tools/pdf-manager/pdf-to-image",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"pdf-scan-enhancer",title:"بهبود اسکن PDF",description:"بهبود کنتراست، چرخش و برش صفحات اسکن‌شده؛ خروجی تصویری",icon:"📑",href:"/tools/pdf-manager/highlight-pdf",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"pdf-watermark-remover",title:"حذف واترمارک PDF",description:"حذف واترمارک‌های ساختاری پشتیبانی‌شده در PDF",icon:"🧽",href:"/tools/pdf-manager/remove-watermark",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"speech-to-text",title:"تبدیل گفتار به متن",description:"تبدیل فایل صوتی یا صدای ضبط‌شده فارسی به متن با Groq Whisper",icon:"🎙️",href:"/tools/speech-to-text",mode:"ai",online:true,group:"هوش مصنوعی",status:"ready" },
  { id:"word-to-pdf",title:"Word به PDF",description:"تبدیل DOCX به PDF با بازسازی صفحه و قالب‌بندی در مرورگر؛ خروجی تصویری و پردازش محلی",icon:"📄",href:"/tools/word-to-pdf",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"pdf-to-word",title:"PDF به Word",description:"استخراج متن PDF و ساخت سند DOCX قابل ویرایش؛ محدودیت در حفظ چیدمان",icon:"📄",href:"/tools/pdf-to-word",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"image-pdf-to-text",title:"عکس و PDF به متن (OCR)",description:"استخراج متن فارسی و انگلیسی از تصویر و PDF؛ دریافت اولیه موتور و مدل زبان، سپس پردازش محلی و خروجی TXT و Word",icon:"🔎",href:"/tools/ocr",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"image-manager",title:"ویرایش عکس",description:"ویرایش تصویر، تغییر اندازه، فشرده‌سازی، تبدیل فرمت، چرخش و فیلترهای پایه",icon:"📷",href:"/tools/image-manager",mode:"image",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"video-manager",title:"ویرایش فیلم",description:"برش زمانی، تغییر وضوح، فشرده‌سازی و خروجی WebM؛ پردازش محلی در مرورگر",icon:"🎬",href:"/tools/video-manager",mode:"file",online:false,group:"فایل و محتوا",status:"ready" },
  { id:"ai-profile",title:"پروفایل هوش مصنوعی",description:"مدیریت حساب مستقل اپلیکیشن و کلید شخصی Groq",icon:"🔐",href:"/tools/ai-profile",mode:"ai",online:true,group:"هوش مصنوعی",status:"ready" },
  { id:"official-letter-ai",title:"تدوین نامه اداری",description:"تدوین و بازنویسی نامه رسمی با هوش مصنوعی",icon:"✉️",href:"/tools/official-letter",mode:"ai",online:true,group:"هوش مصنوعی",status:"ready" },
  { id:"text-to-speech-ai",title:"تبدیل متن به صوت",description:"تبدیل متن فارسی به گفتار طبیعی با Ditfa",icon:"🔊",href:"/tools/text-to-speech",mode:"ai",online:true,group:"هوش مصنوعی",status:"ready" },
  { id:"thesis-idea-ai",title:"ایده پایان‌نامه",description:"ایده‌پردازی و توسعه موضوعات پژوهشی",icon:"🎓",href:"/tools/thesis-idea",mode:"ai",online:true,group:"هوش مصنوعی",status:"ready" },
  { id:"writing-correction-ai",title:"اصلاح نگارش متن",description:"اصلاح نگارشی و روان‌سازی متن فارسی",icon:"✍️",href:"/tools/text-corrector",mode:"ai",online:true,group:"هوش مصنوعی",status:"ready" },
  { id:"ai-image-studio",title:"ساخت و ویرایش تصویر",description:"تولید تصویر با مدل مولد؛ در Groq ارائه نشده است",icon:"🎨",href:"/tools/ai-image",mode:"ai",online:true,group:"هوش مصنوعی",status:"disabled",disabledReason:"در حال حاضر کلید Groq شما به مدل تولید تصویر متصل نیست." },
  { id:"ai-video-studio",title:"ساخت ویدیو",description:"تولید ویدیوی کوتاه از توضیح متنی؛ فعلاً بدون ارائه‌دهنده",icon:"🎞️",href:"/tools/ai-video",mode:"ai",online:true,group:"هوش مصنوعی",status:"disabled",disabledReason:"در فهرست مدل‌های Groq سرویس تولید ویدیو وجود ندارد." },
  { id:"ai-music-studio",title:"ساخت موسیقی",description:"تولید موسیقی در سبک و حال‌وهوای دلخواه؛ فعلاً بدون ارائه‌دهنده",icon:"🎵",href:"/tools/ai-music",mode:"ai",online:true,group:"هوش مصنوعی",status:"disabled",disabledReason:"در فهرست مدل‌های Groq سرویس تولید موسیقی وجود ندارد." },
  { id:"ai-documents",title:"مدیریت اسناد هوشمند",description:"خلاصه‌سازی، استخراج نکات و پرسش‌وپاسخ اسناد",icon:"📑",href:"/tools/ai-documents",mode:"ai",online:true,group:"هوش مصنوعی",status:"ready" },
  { id:"ai-study",title:"آموزش و حل سؤال",description:"حل تشریحی و توضیح مرحله‌به‌مرحله مسائل",icon:"🧠",href:"/tools/ai-study",mode:"ai",online:true,group:"هوش مصنوعی",status:"ready" },
  { id:"ai-prompt",title:"پرامپت‌ساز",description:"تبدیل ایده خام به پرامپت حرفه‌ای",icon:"✨",href:"/tools/ai-prompt",mode:"ai",online:true,group:"هوش مصنوعی",status:"ready" }
];

export const visibleToolCatalog = toolCatalog.filter((tool) => tool.status !== "disabled" && tool.visible !== false);

export function getToolByPath(path: string) {
  return toolCatalog.find((tool) => tool.href === path);
}
