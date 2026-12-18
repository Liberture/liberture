import { PillarTag } from "@/components/habits/marketplace/pillar-tag"
import { Badge } from "@/components/ui/badge"
import { profilePillars } from "@/lib/pillars"

export function ArticleTopicTags({ topics }: { topics: string[] }) {
  const seen = new Set<string>()
  return <>{profilePillars(topics.join(',')).map(id => <PillarTag key={id} pillar={id} />)}{topics.map(topic => {
    const [pillar] = profilePillars(topic)
    const key = topic.trim().toLowerCase()
    if (pillar || !key || seen.has(key)) return null
    seen.add(key)
    return <Badge key={key} variant="secondary">{topic}</Badge>
  })}</>
}
