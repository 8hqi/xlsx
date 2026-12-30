// Checks a value against the part of JSON Schema that the tools use. The schema shown to the assistants is the one applied.
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const TYPES = {
	object: isObject,
	array: Array.isArray,
	string: (v) => typeof v === "string",
	number: (v) => typeof v === "number" && Number.isFinite(v),
	integer: Number.isSafeInteger,
	boolean: (v) => typeof v === "boolean",
	null: (v) => v === null,
};
const kindOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
const shown = (v) => JSON.stringify(typeof v === "string" ? v.slice(0, 60) : v);

/** The first thing wrong with a value, in words an assistant can act on; null when it fits the schema. */
export function schemaError(value, schema, at = "arguments") {
	const types = [schema.type ?? []].flat();
	if (types.length && !types.some((type) => TYPES[type](value))) return `${at} must be of type ${types.join(" or ")}, not ${kindOf(value)}.`;
	if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of ${schema.enum.map(shown).join(", ")}, not ${shown(value)}.`;
	if (typeof value === "string") {
		if (value.length < (schema.minLength ?? 0)) return `${at} must not be empty.`;
		if (value.length > (schema.maxLength ?? Infinity)) return `${at} is too long: ${value.length} characters, ${schema.maxLength} at most.`;
	}
	if (typeof value === "number") {
		if (value < (schema.minimum ?? -Infinity)) return `${at} must be at least ${schema.minimum}, not ${value}.`;
		if (value > (schema.maximum ?? Infinity)) return `${at} must be at most ${schema.maximum}, not ${value}.`;
	}
	if (Array.isArray(value)) {
		if (value.length < (schema.minItems ?? 0)) return `${at} must hold at least ${schema.minItems} item(s).`;
		if (value.length > (schema.maxItems ?? Infinity)) return `${at} holds ${value.length} items, ${schema.maxItems} at most: call the tool several times with fewer.`;
		for (let i = 0; schema.items && i < value.length; i++) {
			const error = schemaError(value[i], schema.items, `${at}[${i}]`);
			if (error) return error;
		}
	}
	if (isObject(value) && (schema.properties || schema.required)) {
		const properties = schema.properties ?? {};
		for (const name of schema.required ?? []) if (!Object.hasOwn(value, name)) return `${at}.${name} is required.`;
		for (const name of Object.keys(value)) {
			if (Object.hasOwn(properties, name)) {
				const error = schemaError(value[name], properties[name], `${at}.${name}`);
				if (error) return error;
			} else if (schema.additionalProperties === false) {
				return `${at} has no property ${shown(name)}. The properties are: ${Object.keys(properties).join(", ")}.`;
			}
		}
	}
	return null;
}
