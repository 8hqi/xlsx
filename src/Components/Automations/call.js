/** Calls the API. @returns {Promise<{ ok, status, data }>} never throws: status 0 without a reply */
export const call = async (url, method = 'GET', body) => {
  try {
    const r = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }
  } catch {
    return { ok: false, status: 0, data: {} }
  }
}

export const hostOf = (url) => { try { return new URL(url).host } catch { return url } }
