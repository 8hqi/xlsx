/** What went wrong, told to the assistant as it is: it must say how to correct the call. */
export const refuse = (message) => Object.assign(new Error(message), { code: "refused" });
