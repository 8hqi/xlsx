"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FILE_LIMITS, filesError, isVideo, mediaMime, megabytes } from "../utils/contact";
import { shrinkImage } from "./Blog/shrinkImage";

/**
 * The pictures and videos that go with a message: [{ id, name, blob, mime, size, url }].
 * add(files) checks them, and makes large photos lighter; nothing is sent here.
 */
export function useContactFiles(onError) {
	const [files, setFiles] = useState([]);
	const [reading, setReading] = useState(false);
	const last = useRef([]);
	const busy = useRef(false);

	const keep = (next) => {
		last.current = next;
		setFiles(next);
	};
	useEffect(() => () => last.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

	const add = async (chosen) => {
		if (busy.current || chosen.length === 0) return;
		onError(undefined);
		// refused before hundreds of photos are read
		if (last.current.length + chosen.length > FILE_LIMITS.count) return onError("fileCount");
		busy.current = true;
		setReading(true);
		try {
			const added = await Promise.all(chosen.map(async (file) => {
				const kind = async (blob) => mediaMime(new Uint8Array(await blob.slice(0, 64).arrayBuffer()));
				let blob = file, mime = await kind(file);
				// also tried on a photo of an unknown kind: some browsers can read HEIC
				if (mime ? !isVideo(mime) : file.type.startsWith("image/")) {
					blob = await shrinkImage(file);
					mime = await kind(blob);
				}
				return { id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, name: file.name, blob, mime, size: blob.size };
			}));
			const error = filesError([...last.current, ...added]);
			if (error) return onError(error);
			keep([...last.current, ...added.map((f) => ({ ...f, url: URL.createObjectURL(f.blob) }))]);
		} catch {
			onError("fileRead");
		} finally {
			busy.current = false;
			setReading(false);
		}
	};
	const remove = (id) => {
		onError(undefined);
		last.current.filter((f) => f.id === id).forEach((f) => URL.revokeObjectURL(f.url));
		keep(last.current.filter((f) => f.id !== id));
	};
	const clear = () => {
		last.current.forEach((f) => URL.revokeObjectURL(f.url));
		keep([]);
	};
	return { files, reading, add, remove, clear };
}

/** Button, limits and previews. error: the message shown under them, errorId its id. */
export default function ContactFiles({ attached, disabled, error, errorId, hintId }) {
	const { t, i18n } = useTranslation();
	const { files, reading, add, remove } = attached;
	const picker = useRef(null);
	const button = useRef(null);
	const size = (bytes) => t("contact.megabytes", { size: megabytes(bytes, i18n.resolvedLanguage) });

	return (
		<div className="sp-files">
			<div className="sp-files__add">
				<button type="button" ref={button} className="cv-btn" disabled={disabled || reading} onClick={() => picker.current.click()}
					aria-describedby={`${hintId}${error ? ` ${errorId}` : ""}`}>
					{reading ? t("contact.files.reading") : t("contact.files.add")}
				</button>
				<span className="sp-hint" id={hintId}>{t("contact.files.limits")}</span>
			</div>
			<input ref={picker} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
				onChange={(e) => {
					const chosen = [...e.target.files];
					e.target.value = "";
					add(chosen);
				}} />
			{files.length > 0 && (
				<ul className="sp-files__list">
					{files.map((f) => (
						<li key={f.id}>
							{isVideo(f.mime) ? <video src={f.url} muted playsInline preload="metadata" /> : <img src={f.url} alt="" />}
							<span className="sp-files__name"><bdi>{f.name}</bdi><small>{size(f.size)}</small></span>
							<button type="button" className="sp-files__remove" disabled={disabled} aria-label={t("contact.files.remove", { name: f.name })}
								onClick={() => { remove(f.id); button.current.focus(); }}>×</button>
						</li>
					))}
				</ul>
			)}
			{error}
		</div>
	);
}
