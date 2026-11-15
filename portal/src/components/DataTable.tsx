import { Table } from 'antd'
import type { TableProps } from 'antd'
import { listCoverage } from '@/lib/listCoverage'

interface DataTableProps<T> extends TableProps<T> {
  /**
   * True total for the surface, from `get_sync_overview`. When present the footer
   * says "N of M items" rather than reporting the fetched window as the total
   * (ADR-0011). Leave it undefined only where the surface genuinely has no cap.
   */
  totalCount?: number | null
}

export function DataTable<T extends object>({ totalCount, pagination, ...props }: DataTableProps<T>) {
  // `pagination={false}` is used by the short lists that opt out entirely.
  let resolvedPagination: TableProps<T>['pagination'] = false
  if (pagination !== false) {
    resolvedPagination = {
      pageSize: 50,
      showSizeChanger: true,
      showTotal: (total: number) => listCoverage(total, totalCount).label,
      ...pagination,
    }
  }

  return (
    <Table<T>
      size="middle"
      rowKey={(record) => String((record as { id?: string }).id ?? JSON.stringify(record))}
      pagination={resolvedPagination}
      scroll={{ x: 'max-content' }}
      {...props}
    />
  )
}
