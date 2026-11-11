import { Alert, Button, Empty, Result, Skeleton } from 'antd'
import type { PropsWithChildren, ReactNode } from 'react'
import { errorText, isMissingBackendError } from '@/lib/queryClient'
import { BackendNotReady } from '@/components/BackendNotReady'

interface AsyncBoundaryProps extends PropsWithChildren {
  loading: boolean
  error: unknown
  empty?: boolean
  emptyText?: string
  emptyExtra?: ReactNode
  onRetry?: () => void
  what?: string
}

export function AsyncBoundary({
  loading,
  error,
  empty,
  emptyText,
  emptyExtra,
  onRetry,
  what = 'data',
  children,
}: AsyncBoundaryProps) {
  if (loading) {
    return (
      <div className="surface-panel">
        <Skeleton active paragraph={{ rows: 6 }} />
      </div>
    )
  }

  if (error) {
    if (isMissingBackendError(error)) {
      return <BackendNotReady what={what} detail={errorText(error)} />
    }
    return (
      <Result
        status="error"
        title={`Could not load ${what}`}
        subTitle={errorText(error)}
        extra={
          onRetry ? (
            <Button onClick={onRetry} type="primary">
              Try again
            </Button>
          ) : null
        }
      />
    )
  }

  if (empty) {
    return (
      <div className="surface-panel">
        <Empty description={emptyText ?? `No ${what} yet`}>{emptyExtra}</Empty>
      </div>
    )
  }

  return <>{children}</>
}

export function InlineError({ error }: { error: unknown }) {
  return <Alert type="error" showIcon message={errorText(error)} />
}
