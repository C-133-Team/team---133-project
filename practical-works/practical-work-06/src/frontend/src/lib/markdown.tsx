// Кастомные рендереры react-markdown: wiki-ссылки [[...]], кликабельные
// чекбоксы, код без повторного разбора wiki-синтаксиса.
import {
  Children,
  cloneElement,
  isValidElement,
  type ReactNode,
} from "react";
import type { Components } from "react-markdown";
import type { Element } from "hast";
import { splitWikiSegments } from "./links";

export interface MarkdownCallbacks {
  onOpenWikiLink?: (target: string) => void;
  onToggleCheckbox?: (line: number, checked: boolean) => void;
}

/** Убирает из разметки авто-чекбоксы react-markdown (рендерим собственные). */
function stripCheckboxes(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if (!isValidElement(child)) return child;
    if (child.type === "input") return null;
    const grand = (child.props as { children?: ReactNode }).children;
    if (grand !== undefined) {
      return cloneElement(child, undefined, stripCheckboxes(grand));
    }
    return child;
  });
}

/** Достаёт «сырой» текст из узла code/pre, чтобы [[...]] внутри кода не стал кнопкой. */
function rawText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const children = (node as { children?: unknown[] }).children;
  if (!Array.isArray(children)) return "";
  return children
    .map((child) => {
      if (child && typeof child === "object" && "value" in child) {
        return typeof (child as { value: unknown }).value === "string"
          ? (child as { value: string }).value
          : "";
      }
      return "";
    })
    .join("");
}

export function makeMarkdownComponents(cb: MarkdownCallbacks): Components {
  return {
    text({ node, children }: { node?: Element; children?: ReactNode }) {
      const nodeValue = node && "value" in node ? node.value : undefined;
      const value =
        typeof nodeValue === "string" ? nodeValue : String(children ?? "");
      if (!value.includes("[[")) return <>{children}</>;
      const segments = splitWikiSegments(value);
      if (segments.every((s) => !s.link)) return <>{children}</>;
      return (
        <>
          {segments.map((seg, i) => {
            if (!seg.link) return <span key={i}>{seg.text}</span>;
            const link = seg.link;
            return (
              <button
                key={i}
                type="button"
                className="wiki-link"
                title={link.target}
                onClick={() => cb.onOpenWikiLink?.(link.target)}
              >
                {link.alias ?? link.target}
              </button>
            );
          })}
        </>
      );
    },
    li({
      node,
      checked,
      children,
    }: {
      node?: Element;
      checked?: boolean | null;
      children?: ReactNode;
    }) {
      if (checked === null || checked === undefined) {
        return <li>{children}</li>;
      }
      const line = node?.position?.start.line;
      const toggle = () => {
        if (line != null) cb.onToggleCheckbox?.(line, !checked);
      };
      return (
        <li className={checked ? "md-task md-task-done" : "md-task"}>
          <span
            className="md-checkbox"
            role="checkbox"
            aria-checked={checked}
            tabIndex={0}
            onClick={toggle}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                toggle();
              }
            }}
          >
            {checked ? "✓" : ""}
          </span>
          {stripCheckboxes(children)}
        </li>
      );
    },
    code({ node, className }: { node?: Element; className?: string }) {
      return <code className={className}>{rawText(node)}</code>;
    },
    a({
      children,
      ...props
    }: {
      children?: ReactNode;
      href?: string;
      title?: string;
    }) {
      return (
        <a {...props} target="_blank" rel="noreferrer">
          {children}
        </a>
      );
    },
    table({ children }: { children?: ReactNode }) {
      return (
        <div className="md-table-wrap">
          <table>{children}</table>
        </div>
      );
    },
    // страховка: авто-чекбоксы react-markdown не показываем
    input() {
      return null;
    },
  };
}
