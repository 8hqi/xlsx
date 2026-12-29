"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { CONTACT_TOPICS } from "../utils/contact";
import Mascot from "./Mascot";
import FormScene from "./scene3d/FormScene";
import "./Converter/converter.css";
import "./Account/account.css";
import "./field.css";
import "./support.css";

const MAX_MESSAGE = 5000;
// the message as sent, then the answer of the server
const OBJECT_KEYS = ["name", "email", "topic", "message", "status", "reply"];

export default function Support() {
	const { t } = useTranslation();
	const id = useId();
	const [form, setForm] = useState({ name: "", email: "", topic: "", message: "", website: "" });
	const [errors, setErrors] = useState({});
	const [status, setStatus] = useState("idle"); // idle | sending | sent | failed
	const [failure, setFailure] = useState("");

	const [focus, setFocus] = useState(null);
	const sentRef = useRef(null);

	// the form is gone once sent: move the focus to the confirmation
	useEffect(() => {
		if (status === "sent") sentRef.current?.focus();
	}, [status]);

	// signed in: the name and email are already known
	useEffect(() => {
		fetch("/api/auth/me")
			.then((r) => (r.ok ? r.json() : null))
			.then((d) => d?.user && setForm((f) => ({ ...f, name: f.name || d.user.username, email: f.email || d.user.email })))
			.catch(() => {});
	}, []);

	const set = (key) => (e) => {
		setForm((f) => ({ ...f, [key]: e.target.value }));
		setErrors((er) => ({ ...er, [key]: undefined }));
	};

	const submit = async (e) => {
		e.preventDefault();
		setStatus("sending");
		setFailure("");
		try {
			const r = await fetch("/api/contact", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(form),
			});
			const data = await r.json().catch(() => ({}));
			if (r.ok) return setStatus("sent");
			if (r.status === 400 && data.errors) {
				setErrors(data.errors);
				setStatus("idle");
				return;
			}
			setFailure(r.status === 429 ? t("contact.errors.tooMany") : t("contact.errors.failed"));
			setStatus("failed");
		} catch {
			setFailure(t("contact.errors.failed"));
			setStatus("failed");
		}
	};

	const error = (key) =>
		errors[key] ? (
			<span className="cv-field-error" id={`${id}-${key}-err`} role="alert">{t(`contact.errors.${errors[key]}`)}</span>
		) : null;

	const sent = status === "sent";
	const refused = status === "failed" || Object.values(errors).some(Boolean);
	const fields = sent
		? { status: "201 Created", reply: form.email }
		: { name: form.name, email: form.email, topic: form.topic, message: form.message.replace(/\s+/g, " ").trim() };

	return (
		<main className="field cv sp">
			<header className="sp-intro">
				<h1 className="field-title">{t("contact.title")}</h1>
				<p className="field-text">{t("contact.text")}</p>
				<FormScene names={OBJECT_KEYS} fields={fields} focus={focus} status={sent ? "success" : refused ? "error" : "idle"} />
			</header>

			<div className="sp-main" onFocus={(e) => setFocus(e.target.dataset.field ?? null)} onBlur={() => setFocus(null)}>
				<Mascot pose={sent ? "success" : "main"} motion="none" className="sp-main__mascot" />
				{sent ? (
				<section className="field-card">
					<h2 className="sp-sent__title" ref={sentRef} tabIndex={-1}>{t("contact.sentTitle")}</h2>
					<p className="field-text">{t("contact.sentText", { email: form.email })}</p>
					<div className="field-actions">
						<Link className="field-btn" href="/">{t("nav.home")}</Link>
						<button type="button" className="field-btn field-btn--light" onClick={() => { setForm((f) => ({ ...f, topic: "", message: "" })); setStatus("idle"); }}>
							{t("contact.another")}
						</button>
					</div>
				</section>
				) : (
				<form className="field-card ac-form sp-form" onSubmit={submit} noValidate>
					<div className="sp-row">
						<label className="ac-field">
							<span>{t("contact.name")}</span>
							<input className="cv-input" name="name" data-field="name" value={form.name} onChange={set("name")} maxLength={100} autoComplete="name"
								aria-invalid={errors.name ? true : undefined} aria-describedby={errors.name ? `${id}-name-err` : undefined} />
							{error("name")}
						</label>
						<label className="ac-field">
							<span>{t("contact.email")}</span>
							<input className="cv-input" type="email" name="email" data-field="email" value={form.email} onChange={set("email")} maxLength={200} autoComplete="email" dir="ltr"
								aria-invalid={errors.email ? true : undefined} aria-describedby={errors.email ? `${id}-email-err` : undefined} />
							{error("email")}
						</label>
					</div>

					<fieldset className="sp-topics" aria-describedby={errors.topic ? `${id}-topic-err` : undefined}>
						<legend className="sp-legend">{t("contact.topic")}</legend>
						<div className="cv-seps__list">
							{CONTACT_TOPICS.map((topic) => (
								<label key={topic} className={`cv-sep${form.topic === topic ? " is-on" : ""}`}>
									<input type="radio" data-field="topic" name={`${id}-topic`} value={topic} checked={form.topic === topic} onChange={set("topic")} />
									<span className="sp-topic">{t(`contact.topics.${topic}`)}</span>
								</label>
							))}
						</div>
						{error("topic")}
					</fieldset>

					<label className="ac-field">
						<span>{t("contact.message")}</span>
						<textarea className="cv-input sp-message" name="message" data-field="message" value={form.message} onChange={set("message")} maxLength={MAX_MESSAGE} rows={6}
							placeholder={form.topic === "bug" ? t("contact.bugPlaceholder") : ""}
							aria-invalid={errors.message ? true : undefined} aria-describedby={`${id}-hint ${id}-count${errors.message ? ` ${id}-message-err` : ""}`} />
						<span className="sp-under">
							<span className="sp-hint" id={`${id}-hint`}>{t(form.topic === "bug" ? "contact.tips.bug" : "contact.tips.privacy")}</span>
							<span className="sp-count" id={`${id}-count`}>{t("contact.count", { count: form.message.length, max: MAX_MESSAGE })}</span>
						</span>
						{error("message")}
					</label>

					{/* left empty by people, filled in by spam bots */}
					<div className="sp-trap" aria-hidden="true">
						<label>Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} /></label>
					</div>

					{failure && <p className="ac-msg is-error" role="alert">{failure}</p>}
					<button type="submit" className="field-btn" disabled={status === "sending"}>
						{status === "sending" ? t("contact.sending") : t("contact.send")}
					</button>
				</form>
				)}
			</div>
		</main>
	);
}
