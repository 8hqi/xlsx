// Token of a shared structure, checked by the server before the query and by the browser before the call.
// Kept apart from sharedStructure.js so that the API routes don't load the converter.

/** 32 random bytes in base64url. */
export const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const isShareToken = (value) => typeof value === "string" && SHARE_TOKEN.test(value);
