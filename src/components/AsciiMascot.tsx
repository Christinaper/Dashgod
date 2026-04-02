// src/components/AsciiMascot.tsx
// Replaces the Canvas mascot. Tiny, inline, no space cost.

import { useEffect, useState } from "react";

export type MascotState = "idle" | "thinking" | "talking" | "listening" | "alert";

const FACES: Record<MascotState, string[]> = {
  idle:      ["( ^_^ )", "( ^‿^ )", "( -_- )", "( ^_^ )"],  // cycles slowly
  thinking:  ["( o_O )", "( O_o )", "( o_O )"],
  talking:   ["( >_< )", "( ≧◡≦)", "( >_< )"],
  listening: ["( ¬_¬ )", "( ^_^ )"],
  alert:     ["( !_! )", "( ×_× )"],
};

interface Props {
  state:     MascotState;
  label?:    string;
  onClick?:  () => void;
}

export default function AsciiMascot({ state, label, onClick }: Props) {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const faces = FACES[state];
    const ms    = state === "idle" ? 3200 : state === "thinking" ? 600 : 900;
    setFrame(0);
    const id = setInterval(
      () => setFrame((f) => (f + 1) % faces.length),
      ms
    );
    return () => clearInterval(id);
  }, [state]);

  const face = FACES[state][frame % FACES[state].length];

  return (
    <span
      onClick={onClick}
      title={`mascot · ${state}`}
      style={{
        fontFamily:  "var(--font)",
        fontSize:    "11px",
        color:       state === "alert" ? "var(--red)"
                   : state === "thinking" ? "var(--amber)"
                   : "var(--green)",
        cursor:      onClick ? "pointer" : "default",
        userSelect:  "none",
        whiteSpace:  "nowrap",
        letterSpacing: "1px",
      }}
    >
      {face}
      {label && (
        <span style={{ color: "var(--dim)", fontSize: "9px",
                       marginLeft: "6px", letterSpacing: "0" }}>
          {label}
        </span>
      )}
    </span>
  );
}