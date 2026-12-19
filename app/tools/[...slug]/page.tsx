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
import ToolQuotaNotice from "@/components/tools/ToolQuotaNotice";
import type { ReactNode } from "react";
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
  let workspace: ReactNode = null;
  if (tool.id === "calculator-hub") workspace = <CalculatorHubWorkspace/>;
  else if (tool.id === "image-manager") workspace = <ImageManagerWorkspace/>;
  else if (tool.id === "video-manager") workspace = <VideoManagerWorkspace/>;
  else if (["invoice-builder","resume-builder","student-council-poster","weekly-study-plan","cybercafe-form-builder","unit-converter","loan-calculator","average-calculator","age-calculator","qr-code-generator"].includes(tool.id)) workspace = <CustomToolWorkspace tool={tool}/>;
  else if (tool.mode === "ai" && tool.status === "ready") workspace = <AiToolWorkspace tool={tool}/>;
  else if (tool.href === "/tools/ocr") workspace = <OcrWorkspace/>;
  else if (tool.href === "/tools/pdf-to-word") workspace = <PdfToWordWorkspace/>;
  else if (tool.href === "/tools/word-to-pdf") workspace = <WordToPdfWorkspace/>;
  else if (tool.href.startsWith("/tools/pdf-manager")) workspace = <main className="mx-auto min-h-screen max-w-3xl px-4 py-8"><PdfToolsWorkspace path={tool.href}/></main>;
  if (!workspace) return notFound();
  return <><ToolQuotaNotice toolId={tool.id}/>{workspace}</>;
}
