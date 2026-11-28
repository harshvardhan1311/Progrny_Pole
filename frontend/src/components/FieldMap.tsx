import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip } from 'react-leaflet'
import type { Row } from '../lib/types'

export function FieldMap({ fields, nodes, height = 360 }: { fields: Row[]; nodes: Row[]; height?: number }) {
  const points = fields.filter((field) => field.latitude && field.longitude)
  const centre: [number, number] = points.length
    ? [Number(points[0].latitude), Number(points[0].longitude)]
    : [32.73, 74.86]
  return (
    <div style={{ height }} className="overflow-hidden rounded-2xl border border-line">
      <MapContainer center={centre} zoom={14} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {points.map((field) => {
          const fieldNodes = nodes.filter((node) => String(node.field_id) === String(field.id))
          return <CircleMarker
            key={field.id}
            center={[Number(field.latitude), Number(field.longitude)]}
            radius={9}
            pathOptions={{ color: '#174331', fillColor: '#83A98A', fillOpacity: 0.8 }}
          >
            <Tooltip>{field.name}</Tooltip>
            <Popup>
              <strong>{field.name}</strong><br />
              {field.area_ha} ha · {field.code}<br />
              {fieldNodes.map((node) => <span key={node.id}>{node.device_id}: {node.computed_status ?? node.status}<br /></span>)}
            </Popup>
          </CircleMarker>
        })}
      </MapContainer>
    </div>
  )
}
