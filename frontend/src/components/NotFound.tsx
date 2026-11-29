import { Link, useLocation } from 'react-router-dom'
import { Card, PageHeader } from './ui'

export function NotFound() {
  const location = useLocation()

  return (
    <div>
      <PageHeader title="Page not found" subtitle="The address does not match a module in this deployment." />
      <Card>
        <p className="text-sm text-muted">Requested path</p>
        <p className="mono mt-1 break-all">{location.pathname}</p>
        <p className="mt-4 text-sm">
          Return to <Link className="text-link" to="/">Field Command</Link>, or use the module navigation to choose a screen.
        </p>
      </Card>
    </div>
  )
}
