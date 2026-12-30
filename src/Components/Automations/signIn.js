import { discoverOauth, finishSignIn, getClient, startSignIn } from '../../utils/mcp/oauth'
import { awaitReply } from '../../utils/mcp/signInWindow'
import { performRequest } from '../../utils/sendRequest'

/**
 * Signs in to an MCP server for an automatic update. The tokens stay in memory until they are sent to the API, once.
 * Must be called during a click: the browser would block the window otherwise.
 * @param {{ url, challenge?, typed?: { id, secret }, signal, onPage: (url) => void }} options
 *   onPage: the address of the sign in page, when no window could be opened
 * @returns {Promise<{ type: "oauth", access, refresh, server, client }>}
 * @throws the codes of oauth.js and of performRequest, and "noRefresh": the access would end before the next update
 */
export async function signInFor({ url, challenge, typed, signal, onPage }) {
  const popup = window.open('', '', 'popup,width=520,height=720')
  if (popup) popup.opener = null
  // from our server, as the updates will be: it reaches the servers that refuse web pages
  const send = (r) => performRequest({ ...r, via: 'server', signal })
  try {
    const { origin } = window.location
    const server = await discoverOauth({ url, challenge, send })
    const client = await getClient({ server, origin, typed, send })
    const { url: page, flow } = await startSignIn({ server, client, origin })
    signal.throwIfAborted()
    const reply = awaitReply(flow.state, signal)
    onPage(page)
    if (popup && !popup.closed) popup.location.replace(page)
    const { access, refresh } = await finishSignIn({ flow, params: await reply, send })
    if (!refresh) throw Object.assign(new Error('noRefresh'), { code: 'noRefresh' })
    return { type: 'oauth', access, refresh, server: { token: server.token, resource: server.resource }, client }
  } catch (e) {
    popup?.close()
    throw e
  }
}
