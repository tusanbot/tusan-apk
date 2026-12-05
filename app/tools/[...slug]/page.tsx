import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ToolWorkspace from "@/components/tools/ToolWorkspace";
import { getToolByPath, toolCatalog } from "@/lib/tool-catalog";

type Props={params:Promise<{slug:string[]}>};

export function generateStaticParams() {
  return toolCatalog.filter(t=>t.href!=="/tools/percentage-calculator").map(t=>({slug:t.href.replace(/^\/tools\//,"").split("/")}));
}
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const {slug}=await params;const tool=getToolByPath("/tools/"+slug.join("/"));
  return {title:tool?tool.title+" | ابزارهای توسن":"ابزارهای توسن",description:tool?.description};
}
export default async function ToolPage({params}:Props){
  const {slug}=await params;const tool=getToolByPath("/tools/"+slug.join("/"));
  if(!tool)return notFound();
  return <ToolWorkspace tool={tool}/>;
}
