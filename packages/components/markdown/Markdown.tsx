import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import rehypeRaw from 'rehype-raw';
import { cn } from '../lib/utils';

import './markdown.css';

/**
 * Formatting-safe HTML sanitizer (runs after rehype-raw).
 *
 * Chapter manuscripts are stored as markdown with embedded HTML for the
 * formatting markdown cannot express (underline, text alignment, spacer
 * paragraphs). That HTML must survive rendering exactly — but arbitrary HTML
 * must never reach the DOM. This transform keeps a strict formatting allowlist
 * and rebuilds every attribute from validated values:
 *
 *  - elements: formatting + structure only (no script/iframe/form/…);
 *    unknown elements are unwrapped (children kept as text), dangerous
 *    containers are dropped entirely with their content;
 *  - attributes: only href (http/https/mailto) on links, https src + alt on
 *    images, and `text-align` style on block elements. Everything else
 *    (event handlers, javascript: URLs, styles, classes, ids) is stripped.
 */
const FORMATTING_ELEMENTS = new Set([
  'p', 'br', 'u', 's', 'del', 'sup', 'sub', 'mark', 'strong', 'em', 'b', 'i',
  'code', 'pre', 'a', 'img', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'hr', 'table', 'thead', 'tbody', 'tr',
  'th', 'td', 'caption',
]);
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'select',
  'textarea', 'button', 'link', 'meta', 'base', 'title', 'svg', 'math',
  'template', 'noscript', 'frame', 'frameset', 'applet', 'audio', 'video',
  'source', 'track', 'portal',
]);
const ALIGN_BLOCKS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'blockquote', 'td', 'th']);
const SAFE_TEXT_ALIGN = new Set(['left', 'center', 'right', 'justify']);

function sanitiseAlignStyle(value: unknown): string | undefined {
  const match = /text-align\s*:\s*(left|center|right|justify)/i.exec(String(value ?? ''));
  return match ? `text-align: ${match[1].toLowerCase()}` : undefined;
}

function sanitiseHref(value: unknown): string | undefined {
  const raw = String(value ?? '').trim();
  return /^(https?:\/\/|mailto:)/i.test(raw) ? raw : undefined;
}

function sanitiseImgSrc(value: unknown): string | undefined {
  const raw = String(value ?? '').trim();
  return /^https:\/\//i.test(raw) ? raw : undefined;
}

function rehypeSanitizeFormatting() {
  return (tree: any) => {
    const walk = (node: any): any[] | null => {
      if (!node || !Array.isArray(node.children)) return null;
      const kept: any[] = [];
      for (const child of node.children) {
        if (child.type !== 'element') {
          kept.push(child);
          continue;
        }
        const tag = String(child.tagName ?? '').toLowerCase();
        if (DROP_WITH_CONTENT.has(tag)) continue; // drop element + content
        if (!FORMATTING_ELEMENTS.has(tag)) {
          // Unknown element: unwrap (keep children as content).
          child.children = walk(child) ?? child.children;
          kept.push(...child.children);
          continue;
        }
        // Rebuild attributes from validated values only.
        const props: Record<string, unknown> = {};
        const raw = child.properties ?? {};
        if (tag === 'a') {
          const href = sanitiseHref(raw.href);
          if (!href) {
            child.children = walk(child) ?? child.children;
            kept.push(...child.children);
            continue;
          }
          props.href = href;
          if (raw.title != null && String(raw.title).length <= 300) props.title = String(raw.title);
          props.rel = 'noopener noreferrer nofollow ugc';
        } else if (tag === 'img') {
          const src = sanitiseImgSrc(raw.src);
          if (!src) continue;
          props.src = src;
          if (raw.alt != null) props.alt = String(raw.alt);
          if (raw.title != null && String(raw.title).length <= 300) props.title = String(raw.title);
          props.loading = 'lazy';
        } else if (ALIGN_BLOCKS.has(tag)) {
          const align = sanitiseAlignStyle(raw.style);
          if (align) props.style = align;
        }
        child.properties = props;
        child.children = walk(child) ?? child.children;
        kept.push(child);
      }
      node.children = kept;
      return kept;
    };
    walk(tree);
    return tree;
  };
}

interface MarkdownProps {
  /** The markdown string to render. */
  children: string;
  /** Additional class names merged onto the prose wrapper. */
  className?: string;
}

/**
 * Renders a markdown string as styled HTML. Use this for read-only rendering
 * of formatted/markdown content (descriptions, AI-generated text, stored
 * rich text from the database, etc.).
 *
 * Supports GitHub Flavored Markdown (tables, strikethrough, task lists), exact
 * line breaks (`remark-breaks`: single newlines render as line breaks, so
 * imported manuscripts keep their spacing), and the safe formatting HTML the
 * MarkdownEditor emits for underline, text alignment and spacer paragraphs
 * (`<u>`, `<p style="text-align: …">`, `<p></p>`). All other raw HTML is
 * stripped by a strict allowlist sanitizer.
 *
 * For an editable rich text input, import `MarkdownEditor` from
 * `@/components/markdown-editor` instead.
 *
 * DO NOT render markdown manually (regex, `dangerouslySetInnerHTML`,
 * marked.js, etc.) and DO NOT swap in a different library — use this
 * component.
 *
 * @example
 * ```tsx
 * import { Markdown } from './'
 *
 * <Markdown>{post.body}</Markdown>
 * ```
 */
export function Markdown({ children, className }: MarkdownProps) {
  return (
    <div className={cn('prose max-w-none', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        rehypePlugins={[rehypeRaw, rehypeSanitizeFormatting]}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
