import React, { useMemo } from 'react'
import { parseMarkdown } from '../../utils/markdown'

const Inline = ({ nodes }) => nodes.map((node, i) => {
  if (typeof node === 'string') return node
  switch (node.type) {
    case 'strong': return <strong key={i}><Inline nodes={node.children} /></strong>
    case 'em': return <em key={i}><Inline nodes={node.children} /></em>
    case 'del': return <del key={i}><Inline nodes={node.children} /></del>
    case 'code': return <code key={i} dir="ltr">{node.text}</code>
    case 'br': return <br key={i} />
    case 'image': return <img key={i} src={node.src} alt={node.alt} loading="lazy" />
    case 'link': return /^https?:/i.test(node.href)
      ? <a key={i} href={node.href} target="_blank" rel="noopener noreferrer"><Inline nodes={node.children} /></a>
      : <a key={i} href={node.href}><Inline nodes={node.children} /></a>
    default: return null
  }
})

const Blocks = ({ blocks }) => blocks.map((block, i) => {
  switch (block.type) {
    case 'heading': {
      const Title = `h${block.level}`
      return <Title key={i}><Inline nodes={block.children} /></Title>
    }
    case 'paragraph': return <p key={i}><Inline nodes={block.children} /></p>
    case 'figure': return (
      <figure key={i}>
        <img src={block.src} alt={block.alt} loading="lazy" />
      </figure>
    )
    case 'pre': return <pre key={i} dir="ltr" tabIndex={0}><code>{block.text}</code></pre>
    case 'quote': return <blockquote key={i}><Blocks blocks={block.children} /></blockquote>
    case 'rule': return <hr key={i} />
    case 'list': {
      const List = block.ordered ? 'ol' : 'ul'
      return (
        <List key={i} start={block.start}>
          {block.items.map((item, n) => (
            // a line of text is not a paragraph: it would be spaced like one
            <li key={n}>{item[0]?.type === 'paragraph' ? <><Inline nodes={item[0].children} /><Blocks blocks={item.slice(1)} /></> : <Blocks blocks={item} />}</li>
          ))}
        </List>
      )
    }
    case 'table': return (
      <div key={i} className="bl-table" tabIndex={0} role="region">
        <table>
          <thead><tr>{block.head.map((cell, c) => <th key={c} scope="col"><Inline nodes={cell} /></th>)}</tr></thead>
          <tbody>{block.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}><Inline nodes={cell} /></td>)}</tr>)}</tbody>
        </table>
      </div>
    )
    default: return null
  }
})

const Markdown = ({ text }) => {
  const blocks = useMemo(() => parseMarkdown(text), [text])
  return <div className="bl-text"><Blocks blocks={blocks} /></div>
}

export default React.memo(Markdown)
