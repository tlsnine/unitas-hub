import { Result, Button } from 'antd'
import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <Result
      status="404"
      title="Page not found"
      subTitle="Check the address, or go back to Overview."
      extra={
        <Link to="/">
          <Button type="primary">Back to overview</Button>
        </Link>
      }
    />
  )
}
