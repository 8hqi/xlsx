/** Fills the elements with their text, in the language of the browser. */
export const text = (key, ...values) => chrome.i18n.getMessage(key, values.map(String));

document.documentElement.lang = chrome.i18n.getUILanguage();
document.documentElement.dir = chrome.i18n.getMessage("@@bidi_dir");
for (const el of document.querySelectorAll("[data-text]")) el.textContent = text(el.dataset.text);
