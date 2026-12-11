import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AiProfileWorkspace from "@/components/tools/AiProfileWorkspace";
import AiToolWorkspace from "@/components/tools/AiToolWorkspace";
import PdfToolsWorkspace from "@/components/tools/PdfToolsWorkspace";
import OcrWorkspace from "@/components/tools/OcrWorkspace";
import PdfToWordWorkspace from "@/components/tools/PdfToWordWorkspace";
import WordToPdfWorkspace from "@/components/tools/WordToPdfWorkspace";
import CustomToolWorkspace from "@/components/tools/CustomToolWorkspace";
import ImageManagerWorkspace from "@/components/tools/ImageManagerWorkspace";
import VideoManagerWorkspace from "@/components/tools/VideoManagerWorkspaceClient";
import CalculatorHubWorkspace from "@/components/tools/CalculatorHubWorkspace";
import { getToolByPath, visibleToolCatalog } from "@/lib/tool-catalog";

type Props={params:Promise<{slug:string[]}>};

export function generateStaticParams() {
  return visibleToolCatalog.filter(t=>t.href!=="/tools/percentage-calculator").map(t=>({slug:t.href.replace(/^\/tools\//,"").split("/")}));
}
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const {slug}=await params;const tool=getToolByPath("/tools/"+slug.join("/"));
  return {title:tool?tool.title+" | ابزارهای توسن":"ابزارهای توسن",description:tool?.description};
}
export default async function ToolPage({params}:Props){
  const {slug}=await params;const tool=getToolByPath("/tools/"+slug.join("/"));
  if(!tool || tool.status === "disabled")return notFound();
  if (tool.href === "/tools/ai-profile") return <AiProfileWorkspace/>;
  if (tool.id === "calculator-hub") return <CalculatorHubWorkspace/>;
  if (tool.id === "image-manager") return <ImageManagerWorkspace/>;
  if (tool.id === "video-manager") return <VideoManagerWorkspace/>;
  if (["invoice-builder","resume-builder","student-council-poster","weekly-study-plan","cybercafe-form-builder","unit-converter","loan-calculator","average-calculator","age-calculator","qr-code-generator"].includes(tool.id)) return <CustomToolWorkspace tool={tool}/>;
  if (tool.mode === "ai" && tool.status === "ready") return <AiToolWorkspace tool={tool}/>;
  if (tool.href === "/tools/ocr") return <OcrWorkspace/>;
  if (tool.href === "/tools/pdf-to-word") return <PdfToWordWorkspace/>;
  if (tool.href === "/tools/word-to-pdf") return <WordToPdfWorkspace/>;
  if (tool.href.startsWith("/tools/pdf-manager")) return <main className="mx-auto min-h-screen max-w-3xl px-4 py-8"><PdfToolsWorkspace path={tool.href}/></main>;
  return notFound();
}
