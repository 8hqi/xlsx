import React from 'react'
import { useTranslation } from 'react-i18next'

const LIMIT = 8

/** Names of columns or values written by the user, cut after a few of them. */
const Names = ({ names, total = names.length }) => {
  const { t } = useTranslation()
  const shown = names.slice(0, LIMIT)
  return (
    <span className="cb-names">
      {shown.map((name, i) => <bdi key={i} className="cb-name">{name}</bdi>)}
      {total > shown.length && <span>{t('combine.more', { count: total - shown.length })}</span>}
    </span>
  )
}

export default Names
