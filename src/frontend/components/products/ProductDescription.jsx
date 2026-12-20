import React from "react";

function sourceUrl(text) {
  if (!/^https:\/\/[^\s]+$/.test(text)) return null;
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

// A small text format: headings, paragraphs and bullet lists. Never renders HTML.
export function ProductDescription({ name, description }) {
  const blocks = (description || "")
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const groups = [];
  for (const block of blocks) {
    if (block.startsWith("- ")) {
      const previous = groups.at(-1);
      if (previous?.type === "list")
        previous.values.push(
          ...block.split("\n").map((s) => s.replace(/^-\s*/, "")),
        );
      else
        groups.push({
          type: "list",
          values: block.split("\n").map((s) => s.replace(/^-\s*/, "")),
        });
    } else groups.push({ type: "text", value: block });
  }
  return (
    <article className="product-description-content">
      <h2>{name}</h2>
      {groups.length ? (
        groups.map((group, index) => {
          if (group.type === "list")
            return (
              <ul key={index}>
                {group.values.map((value, i) => (
                  <li key={i}>{value}</li>
                ))}
              </ul>
            );
          if (/^#{2,3}\s/.test(group.value))
            return <h3 key={index}>{group.value.replace(/^#{2,3}\s*/, "")}</h3>;
          const source = sourceUrl(group.value);
          if (source)
            return (
              <a
                className="product-source-link"
                key={index}
                href={group.value}
                target="_blank"
                rel="noopener noreferrer"
              >
                Xem thông tin sản phẩm tại {source.hostname}
              </a>
            );
          return <p key={index}>{group.value}</p>;
        })
      ) : (
        <p>Thông tin chi tiết đang được cập nhật.</p>
      )}
    </article>
  );
}
