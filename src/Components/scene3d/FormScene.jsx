"use client";

import React, { useEffect, useRef } from "react";
import Mascot from "../Mascot";
import { useScene } from "./useScene";
import "./scene.css";

// same width as the layout change of the pages that use it
const WIDE = "(min-width: 60.01rem)";

/**
 * A form as a 3D JSON object, for the eye only: every field is labelled in the form itself.
 * @param names   every key the object can have, top to bottom
 * @param fields  { key: text } for the keys shown now
 * @param focus   key of the field in use
 * @param status  idle | error | success
 * @param frame   optional { w, h, y } the camera keeps in view
 * @param labels  optional { key: text } written on the key tiles instead of the keys
 */
const FormScene = ({ names, fields, focus, status, frame, labels }) => {
  const latest = useRef(null);
  latest.current = { fields, focus, status, labels };

  const { boxRef, canvasRef, sceneRef, state, mounted } = useScene(async ({ canvas, still }) => {
    const { createJsonObject } = await import("./jsonObject");
    const scene = createJsonObject({ canvas, still, names, view: frame });
    scene.update(latest.current);
    return scene;
  }, { media: WIDE });

  const signature = JSON.stringify(latest.current);
  useEffect(() => { sceneRef.current?.update(latest.current); }, [signature, sceneRef]);

  return (
    <div className="scene3d" ref={boxRef} aria-hidden="true">
      {state === "failed" && <Mascot pose="main" motion="none" className="scene3d__fallback" />}
      {mounted && <canvas ref={canvasRef} className={`scene3d__canvas${state === "ready" ? " is-ready" : ""}`} />}
    </div>
  );
};

export default FormScene;
