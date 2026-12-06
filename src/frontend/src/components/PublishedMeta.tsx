import { formatDateTime } from "../contests/contestFormat";

interface Published {
  author: string;
  publishedAt: string;
  updatedAt: string | null;
}

export function PublishedMeta({ item }: { item: Published }) {
  return (
    <p className="text-sm text-muted tabular-nums">
      Posted {formatDateTime(item.publishedAt)} by {item.author}
      {item.updatedAt && ` · Edited ${formatDateTime(item.updatedAt)}`}
    </p>
  );
}
