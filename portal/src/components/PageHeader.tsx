import type { ReactNode } from 'react'
import { Typography } from 'antd'

const { Paragraph } = Typography

interface PageHeaderProps {
  title: string
  description?: string
  extra?: ReactNode
  /** Semantics only. Defaults to 1: a PageHeader is the page's primary heading. */
  level?: 1 | 2 | 3
}

export function PageHeader({ title, description, extra, level = 1 }: PageHeaderProps) {
  const Heading = `h${level}` as 'h1' | 'h2' | 'h3'

  return (
    <div className="page-header">
      <div>
        <Heading className="page-title">{title}</Heading>
        {description ? (
          <Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
            {description}
          </Paragraph>
        ) : null}
      </div>
      {extra ? <div className="page-header-actions">{extra}</div> : null}
    </div>
  )
}
