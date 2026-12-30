const MAX_SIDE = 1600;
const FINE = 400 * 1024;

/** A photo of a phone weighs several MB: it is made smaller before it is sent. GIFs keep their animation. */
export async function shrinkImage(file) {
	if (file.type === "image/gif") return file;
	try {
		const bitmap = await createImageBitmap(file);
		const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
		if (scale === 1 && file.size <= FINE) return file;
		const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
		canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
		return blob && blob.size < file.size ? blob : file;
	} catch {
		return file; // the server tells what is wrong with it
	}
}
