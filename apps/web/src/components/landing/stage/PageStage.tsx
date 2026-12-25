import { useEffect, useRef } from "react";
import type { Stage } from "@/components/landing/stage/stage";

/** The pages behind the whole landing page. onReady gets null when they cannot be drawn. */
export function PageStage({ onReady }: { onReady: (stage: Stage | null) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    let made: Stage | null = null;
    // A new canvas each time: a WebGL context cannot be given back and taken again.
    const canvas = hostRef.current!.appendChild(document.createElement("canvas"));
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scenes = [...document.querySelectorAll<HTMLElement>("[data-scene]")];
    import("@/components/landing/stage/stage")
      .then(({ createStage }) => createStage(canvas, scenes, still))
      .catch(() => null) // no picture or no WebGL: the text and the paper are enough
      .then((result) => {
        if (gone) return result?.destroy();
        made = result;
        canvas.classList.toggle("is-ready", result !== null);
        onReady(result);
      });
    return () => {
      gone = true;
      made?.destroy();
      canvas.remove();
    };
  }, [onReady]);

  return <div ref={hostRef} className="lp-stage" aria-hidden="true" />;
}
