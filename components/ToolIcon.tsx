import {
  Calculator, CreditCard, ArrowLeftRight, GraduationCap, Cake, QrCode, ReceiptText,
  FileUser, Vote, CalendarDays, ClipboardList, FolderOpen, Combine, Scissors,
  Shrink, Image, ScanLine, ScanText, Mic, FileText, FileOutput, FileSearch,
  Camera, Video, UserRound, Mail, Volume2, Lightbulb, SpellCheck, Palette,
  Clapperboard, Music2, Files, Brain, WandSparkles, type LucideIcon
} from "lucide-react";

const toolIcons: Record<string, LucideIcon> = {
  "calculator-hub": Calculator,
  "percentage-calculator": Calculator,
  "loan-calculator": CreditCard,
  "unit-converter": ArrowLeftRight,
  "average-calculator": GraduationCap,
  "age-calculator": Cake,
  "qr-code-generator": QrCode,
  "invoice-builder": ReceiptText,
  "resume-builder": FileUser,
  "student-council-poster": Vote,
  "weekly-study-plan": CalendarDays,
  "cybercafe-form-builder": ClipboardList,
  "pdf-manager": FolderOpen,
  "pdf-merge": Combine,
  "pdf-split": Scissors,
  "pdf-compress": Shrink,
  "image-to-pdf": Image,
  "pdf-to-image": ScanLine,
  "pdf-scan-enhancer": ScanText,
  "pdf-watermark-remover": FileSearch,
  "speech-to-text": Mic,
  "word-to-pdf": FileOutput,
  "pdf-to-word": FileText,
  "image-pdf-to-text": ScanText,
  "image-manager": Camera,
  "video-manager": Video,
  "ai-profile": UserRound,
  "official-letter-ai": Mail,
  "text-to-speech-ai": Volume2,
  "thesis-idea-ai": Lightbulb,
  "writing-correction-ai": SpellCheck,
  "ai-image-studio": Palette,
  "ai-video-studio": Clapperboard,
  "ai-music-studio": Music2,
  "ai-documents": Files,
  "ai-study": Brain,
  "ai-prompt": WandSparkles
};

export function ToolIcon({ toolId, mode, size = 22, className = "" }: {
  toolId: string; mode?: string; size?: number; className?: string;
}) {
  const Icon = toolIcons[toolId] ?? (mode === "ai" ? WandSparkles : mode === "image" ? Image : mode === "percentage" ? Calculator : FileText);
  return <span className={`tool-glyph ${className}`} data-kind={mode ?? "file"} aria-hidden="true">
    <Icon size={size} strokeWidth={1.9}/>
  </span>;
}
