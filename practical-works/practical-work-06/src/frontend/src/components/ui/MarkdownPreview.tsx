import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  makeMarkdownComponents,
  type MarkdownCallbacks,
} from "../../lib/markdown";

interface Props extends MarkdownCallbacks {
  source: string;
}

export function MarkdownPreview({
  source,
  onOpenWikiLink,
  onToggleCheckbox,
}: Props) {
  return (
    <div className="prose-tempo">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={makeMarkdownComponents({ onOpenWikiLink, onToggleCheckbox })}
      >
        {source || "*Пока пусто.*"}
      </ReactMarkdown>
    </div>
  );
}
