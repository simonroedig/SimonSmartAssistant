import type { Metadata } from "next";
import { WorkView } from "@/components/work/work-view";

export const metadata: Metadata = { title: "Work time" };

export default async function WorkPage({ searchParams }: PageProps<"/planner/work">) {
  const { day } = await searchParams;
  return <WorkView requestedDay={typeof day === "string" ? day : undefined} />;
}
