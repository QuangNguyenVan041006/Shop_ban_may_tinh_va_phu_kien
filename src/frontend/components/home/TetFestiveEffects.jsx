import React, { useEffect, useRef, useState } from "react";

function FlowerPetals({ gold = false }) {
  return (
    <>
      <g fill={gold ? "#ffdf69" : "#ffb3ce"}>
        {[0, 72, 144, 216, 288].map((angle) => (
          <ellipse
            key={angle}
            cx="50"
            cy="29"
            rx="17"
            ry="23"
            transform={`rotate(${angle} 50 50)`}
          />
        ))}
      </g>
      <circle cx="50" cy="50" r="10" fill={gold ? "#de9228" : "#d95c79"} />
      <g fill="#fff1aa">
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <circle
            key={angle}
            cx="50"
            cy="44"
            r="2"
            transform={`rotate(${angle} 50 50)`}
          />
        ))}
      </g>
    </>
  );
}
function Flower({ gold, ...props }) {
  return (
    <svg {...props} viewBox="0 0 100 100" aria-hidden="true">
      <FlowerPetals gold={gold} />
    </svg>
  );
}
export function TetFlowerFrame() {
  return (
    <div className="tet-flower-frame" aria-hidden="true">
      {[false, true].map((gold) => (
        <svg
          key={String(gold)}
          className={`tet-flower-branch ${gold ? "tet-flower-branch--mai" : "tet-flower-branch--peach"}`}
          viewBox="0 0 180 220"
        >
          <g
            fill="none"
            stroke={gold ? "#9a641f" : "#8f3548"}
            strokeWidth="4"
            strokeLinecap="round"
          >
            <path d="M-5 225Q42 171 47 118T144 8M35 162Q97 153 141 90M49 110Q17 79 25 37M83 56Q119 57 163 41" />
          </g>
          {[
            [42, 148, 0.4],
            [92, 136, 0.34],
            [135, 94, 0.32],
            [43, 100, 0.38],
            [28, 50, 0.3],
            [83, 54, 0.38],
            [143, 21, 0.32],
            [160, 47, 0.25],
          ].map(([x, y, size], i) => (
            <g
              key={i}
              transform={`translate(${x - 50 * size} ${y - 50 * size}) scale(${size})`}
            >
              <FlowerPetals gold={gold} />
            </g>
          ))}
          <g fill="#abca65">
            <ellipse
              cx="64"
              cy="157"
              rx="4"
              ry="11"
              transform="rotate(40 64 157)"
            />
            <ellipse
              cx="114"
              cy="66"
              rx="4"
              ry="10"
              transform="rotate(55 114 66)"
            />
          </g>
        </svg>
      ))}
      <Flower className="tet-frame-flower tet-frame-flower--pink" />
      <Flower gold className="tet-frame-flower tet-frame-flower--gold" />
    </div>
  );
}

export function TetFestiveEffects() {
  const canvas = useRef(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const element = canvas.current,
      context = element?.getContext("2d");
    if (!context) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0,
      height = 0,
      frame = 0,
      last = 0,
      nextBurst = 0,
      index = 0,
      particles = [];
    const colors = ["#ffd56a", "#ffb4cf", "#fff0b0", "#ff9a6b"];
    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        width < 640 ? 1 : 1.5,
      );
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      particles = [];
    }
    function burst() {
      const x = width * (index % 2 ? 0.88 : 0.12),
        y = height * [0.15, 0.22, 0.75, 0.13][index % 4];
      const count = width < 640 ? 30 : 48,
        color = colors[index % colors.length];
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count,
          speed = 35 + Math.random() * 85;
        particles.push({
          x,
          y,
          oldX: x,
          oldY: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 1.5 + Math.random() * 0.7,
          color,
        });
      }
      particles = particles.slice(-150);
      index++;
    }
    function draw(now) {
      frame = requestAnimationFrame(draw);
      if (now - last < 1000 / 30) return;
      const step = Math.min((now - last) / 1000, 0.06);
      last = now;
      context.clearRect(0, 0, width, height);
      if (now >= nextBurst) {
        burst();
        nextBurst = now + 1600;
      }
      particles = particles.filter((p) => p.age < p.life);
      for (const p of particles) {
        p.age += step;
        p.oldX = p.x;
        p.oldY = p.y;
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.vy += 27 * step;
        p.vx *= 0.987;
        context.globalAlpha = Math.max(0, (1 - p.age / p.life) * 0.85);
        context.strokeStyle = p.color;
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(p.oldX, p.oldY);
        context.lineTo(p.x, p.y);
        context.stroke();
        context.fillStyle = p.color;
        context.beginPath();
        context.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
    }
    function sync() {
      cancelAnimationFrame(frame);
      frame = 0;
      const stopped = document.hidden || reduced.matches;
      setPaused(stopped);
      element.dataset.running = String(!stopped);
      if (stopped) {
        context.clearRect(0, 0, width, height);
        particles = [];
        return;
      }
      last = performance.now();
      nextBurst = 0;
      frame = requestAnimationFrame(draw);
    }
    resize();
    sync();
    const resized = () => {
      resize();
      sync();
    };
    window.addEventListener("resize", resized);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resized);
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
      context.clearRect(0, 0, width, height);
    };
  }, []);
  return (
    <div
      className={`tet-festive-effects${paused ? " is-paused" : ""}`}
      aria-hidden="true"
    >
      <canvas ref={canvas} className="tet-fireworks" />
      <div className="tet-floating-flowers">
        {Array.from({ length: 10 }, (_, i) => (
          <Flower
            key={i}
            gold={i % 2 === 1}
            className="tet-floating-flower"
            style={{
              left: `${3 + i * 10}%`,
              width: `${18 + (i % 3) * 7}px`,
              animationDuration: `${11 + (i % 4) * 2}s`,
              animationDelay: `${-i * 2.3}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
