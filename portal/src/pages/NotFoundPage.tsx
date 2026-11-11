import { Result, Button } from 'antd'
import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <Result
      status="404"
      title="Not found"
      subTitle="That portal page does not exist."
      extra={
        <Link to="/">
          <Button type="primary">Back to overview</Button>
        </Link>
      }
    />
  )
}
