import { TabLinks } from "@/components/ui";

const TABS = [
  { key: "overview", label: "🏛️ Overview", href: "/government" },
  { key: "jobs", label: "💼 Jobs", href: "/government/jobs" },
  { key: "court", label: "⚖️ Court", href: "/government/court" },
  { key: "prison", label: "🔒 Prison & work sentences", href: "/government/prison" },
  { key: "orgs", label: "🜲 Organisations", href: "/government/organisations" },
  { key: "takeovers", label: "⚠️ Takeovers", href: "/government/takeovers" },
];

export default function GovTabs({ current }: { current: string }) {
  return <TabLinks tabs={TABS} current={current} />;
}
