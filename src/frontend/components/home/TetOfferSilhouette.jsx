import React, { useId } from "react";

export function TetOfferSilhouette() {
  const id = useId();
  const outline =
    "M96 68C106 29 178 39 209 20C245-1 395-1 431 20C462 39 534 29 544 68C550 94 599 80 612 116L625 163C644 200 620 237 628 272C638 310 612 348 626 383C641 424 620 457 613 491C604 534 620 565 574 579C550 587 541 607 504 608C450 607 428 624 320 616C212 624 190 607 136 608C99 607 90 587 66 579C20 565 36 534 27 491C20 457-1 424 14 383C28 348 2 310 12 272C20 237-4 200 15 163L28 116C41 80 90 94 96 68Z";
  return (
    <svg
      className="tet-offer-silhouette"
      viewBox="0 0 640 624"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={id + "-red"} x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="#e72d36" />
          <stop offset=".48" stopColor="#bb0b24" />
          <stop offset="1" stopColor="#800c23" />
        </linearGradient>
        <path id={id + "-outline"} d={outline} />
      </defs>
      <use
        href={"#" + id + "-outline"}
        fill={`url(#${id}-red)`}
        stroke="#f5c773"
        strokeWidth="3"
      />
      <use
        href={"#" + id + "-outline"}
        transform="translate(6 6) scale(.981 .98)"
        fill="none"
        stroke="#ffe9ab"
        strokeOpacity=".5"
        strokeWidth="1"
      />
    </svg>
  );
}
