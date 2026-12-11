import React from 'react';
import "./wheel-face.css";

export function WheelFace({ entries, rotation, isShow = false }) {
  const colors = isShow
    ? [
        "#da5d75",
        "#638bd7",
        "#51ad99",
        "#e6b443",
        "#a378ca",
        "#e18d5e",
        "#5c9fca",
        "#d76b9f",
      ]
    : ["#5279d6", "#b47ad2", "#4ba395", "#e0ab43", "#d57a8f", "#649dc5"];
  const background = entries.length
    ? `conic-gradient(${entries.map((_, i) => `${colors[i % colors.length]} ${(i * 360) / entries.length}deg ${((i + 1) * 360) / entries.length}deg`).join(",")})`
    : "#e2e8f0";
  return (
    <div className="lp-wheel-stage">
      {isShow && (
        <div className="lp-wheel-bulbs" aria-hidden="true">
          {Array.from({ length: 20 }, (_, i) => (
            <span
              key={i}
              style={{
                transform: `rotate(${i * 18}deg) translateY(-145px)`,
                animationDelay: `${i % 2 ? "-0.7s" : "0s"}`,
              }}
            />
          ))}
        </div>
      )}
      <span className="lp-wheel-pointer" aria-hidden="true">
        ▼
      </span>
      <div
        className="lp-wheel"
        aria-hidden="true"
        style={{ background, transform: `rotate(${rotation}deg)` }}
      >
        {entries.map((e, i) => (
          <span
            key={e.index}
            style={{
              width: isShow
                ? Math.min(
                    62,
                    Math.max(
                      22,
                      Math.floor(
                        ((2 * Math.PI * 104) / entries.length) * 0.78,
                      ),
                    ),
                  )
                : undefined,
              marginLeft: isShow
                ? -Math.min(
                    62,
                    Math.max(
                      22,
                      Math.floor(
                        ((2 * Math.PI * 104) / entries.length) * 0.78,
                      ),
                    ),
                  ) / 2
                : undefined,
              transform: `rotate(${((i + 0.5) * 360) / entries.length}deg) translateY(-${isShow ? 104 : 92}px) rotate(-${((i + 0.5) * 360) / entries.length}deg)`,
            }}
          >
            {isShow && entries.length <= 12
              ? e.label.replace(/\s*điểm$/iu, "").length > 14
                ? e.label.replace(/\s*điểm$/iu, "").slice(0, 12) + "…"
                : e.label.replace(/\s*điểm$/iu, "")
              : i + 1}
          </span>
        ))}
      </div>
      <span className="lp-wheel-center" aria-hidden="true">
        ★
      </span>
    </div>
  );
}
