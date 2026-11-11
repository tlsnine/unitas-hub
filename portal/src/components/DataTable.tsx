import { Table } from 'antd'
import type { TableProps } from 'antd'

export function DataTable<T extends object>(props: TableProps<T>) {
  return (
    <Table<T>
      size="middle"
      rowKey={(record) => String((record as { id?: string }).id ?? JSON.stringify(record))}
      pagination={{ pageSize: 50, showSizeChanger: true, showTotal: (total) => `${total} items` }}
      scroll={{ x: 'max-content' }}
      {...props}
    />
  )
}
