import type { ReactNode } from 'react'
import { Typography } from 'antd'

const { Title, Paragraph } = Typography

interface PageHeaderProps {
  title: string
  description?: string
  extra?: ReactNode
}

export function PageHeader({ title, description, extra }: PageHeaderProps) {
  return (
    <div className="page-header">
      <div>
        <Title level={3} style={{ margin: 0 }}>
          {title}
        </Title>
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
