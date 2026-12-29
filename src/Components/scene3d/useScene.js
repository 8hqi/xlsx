"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Mounts a three.js scene: loads it after the page, keeps its size, pauses it off screen,
 * passes the mouse on and cleans up.
 * @param load   async ({ canvas, still }) => scene, with resize, setVisible, setPointer and dispose
 * @param media  only mount while this media query matches, so other screens never download three.js
 */
export const useScene = (load, { media } = {}) => {
	const boxRef = useRef(null);
	const canvasRef = useRef(null);
	const sceneRef = useRef(null);
	const loadRef = useRef(load);
	loadRef.current = load;
	const [state, setState] = useState("loading"); // loading | ready | failed
	const [wanted, setWanted] = useState(!media);

	useEffect(() => {
		if (!media) return;
		const query = window.matchMedia(media);
		const change = () => setWanted(query.matches);
		change();
		query.addEventListener("change", change);
		return () => query.removeEventListener("change", change);
	}, [media]);

	useEffect(() => {
		if (!wanted) return;
		let cancelled = false;
		let cleanUp = () => {};

		const start = async () => {
			const { loadSceneFonts } = await import("./stage");
			await loadSceneFonts();
			if (cancelled) return;
			const scene = await loadRef.current({
				canvas: canvasRef.current,
				still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
			});
			if (cancelled) return scene.dispose();
			sceneRef.current = scene;

			const box = boxRef.current;
			const size = new ResizeObserver(([entry]) => scene.resize(entry.contentRect.width, entry.contentRect.height));
			size.observe(box);
			const seen = new IntersectionObserver(([entry]) => scene.setVisible(entry.isIntersecting));
			seen.observe(box);
			// from -0.5 to 0.5 over the scene, beyond that outside of it
			const move = (e) => {
				if (e.pointerType !== "mouse") return;
				const r = box.getBoundingClientRect();
				scene.setPointer((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
			};
			window.addEventListener("pointermove", move);

			cleanUp = () => {
				size.disconnect();
				seen.disconnect();
				window.removeEventListener("pointermove", move);
				sceneRef.current = null;
				scene.dispose();
			};
			setState("ready");
		};

		start().catch(() => { if (!cancelled) setState("failed"); }); // no WebGL: the mascot stands in
		return () => { cancelled = true; cleanUp(); };
	}, [wanted]);

	return { boxRef, canvasRef, sceneRef, state, mounted: wanted && state !== "failed" };
};
