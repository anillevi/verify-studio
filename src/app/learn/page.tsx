import { LearningHub } from "@/components/learning/learning-hub";

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ path?: string }> }) {
  const { path } = await searchParams;
  return <LearningHub initialPathId={path} />;
}
