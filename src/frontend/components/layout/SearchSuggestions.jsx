import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../../services/http.js";
export function SearchSuggestions({ query, onChoose }) {
  const [rows, S] = useState([]);
  useEffect(() => {
    S([]);
    if (query.trim().length < 2) return;
    const controller = new AbortController(),
      timer = setTimeout(() => {
        request("/search/suggestions?q=" + encodeURIComponent(query.trim()), {
          signal: controller.signal,
        })
          .then((r) => {
            if (!controller.signal.aborted)
              S(Array.isArray(r.data) ? r.data : []);
          })
          .catch(() => {});
      }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  if (!rows.length) return null;
  return (
    <ul className="search-suggestions" aria-label="Sản phẩm gợi ý">
      {rows.map((p) => (
        <li key={p.id}>
          <Link onClick={onChoose} to={"/product/" + p.slug}>
            {p.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
