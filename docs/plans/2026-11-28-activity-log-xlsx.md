# Activity Log XLSX Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expose the existing AuditLog as a technician-only preview and downloadable `.xlsx` workbook.

**Architecture:** FastAPI adds read endpoints beside the existing analytics exports. `openpyxl` builds a real workbook in memory; the frontend uses the existing `api.download()` helper from a new Activity Log page. No schema change and no audit-write change.

**Tech Stack:** FastAPI, SQLAlchemy, openpyxl 3.1, pytest/TestClient, React, TypeScript.

---

## File structure

- Modify `backend/requirements.txt` — add openpyxl.
- Modify `backend/app/routers/analytics.py` — add activity JSON and XLSX endpoints.
- Modify `backend/tests/test_platform.py` — add role gate and workbook tests.
- Create `frontend/src/pages/ActivityLog.tsx` — preview table and download button.
- Modify `frontend/src/App.tsx` — add `/activity` route.
- Test: `python -m pytest tests -q`; `npm run build`; browser download check.

## Tasks

### Task 1: Write failing backend tests

**Files:**
- Modify: `backend/tests/test_platform.py`

- [ ] **Step 1: Add imports**

Edit the top of `backend/tests/test_platform.py` so it starts as follows:

```python
"""Core behaviour tests: ingestion, rules, safety, auth, history, reports."""
import io
from datetime import datetime, timedelta
from zipfile import ZipFile

from openpyxl import load_workbook

from .conftest import auth
```

- [ ] **Step 2: Add role-gate test**

Append this test:

```python
def test_activity_log_is_technician_only(client):
    farmer = client.post(
        "/api/auth/login",
        json={"email": "farmer@progeny.local", "password": "DemoPass123!"},
    ).json()
    headers = auth(farmer["token"])
    assert client.get("/api/analytics/activity", headers=headers).status_code == 403
    assert client.get("/api/analytics/activity.xlsx", headers=headers).status_code == 403
```

- [ ] **Step 3: Add workbook test**

Append this test:

```python
def test_activity_log_json_and_xlsx_export(client, admin_token):
    created = client.post(
        "/api/crops",
        json={"field_id": 1, "name": "Export Wheat", "area_ha": 1},
        headers=auth(admin_token),
    )
    assert created.status_code == 201, created.text
    assert client.post(
        "/api/farms", json={"name": "=1+1"}, headers=auth(admin_token)
    ).status_code == 201

    preview = client.get("/api/analytics/activity?days=30", headers=auth(admin_token))
    assert preview.status_code == 200, preview.text
    items = preview.json()["items"]
    assert any(item["action"] == "crop.register" and item["actor"] == "admin@progeny.local" for item in items)

    workbook = client.get("/api/analytics/activity.xlsx?days=30", headers=auth(admin_token))
    assert workbook.status_code == 200, workbook.text
    assert workbook.content.startswith(b"PK")
    assert "spreadsheetml" in workbook.headers["content-type"]
    assert "attachment;" in workbook.headers["content-disposition"]
    with ZipFile(io.BytesIO(workbook.content)) as archive:
        names = set(archive.namelist())
        assert "xl/workbook.xml" in names
        assert "xl/worksheets/sheet1.xml" in names
    sheet = load_workbook(io.BytesIO(workbook.content)).active
    assert [cell.value for cell in sheet[1]] == ["timestamp", "actor", "action", "target", "result", "detail"]
    assert any(row[2] == "crop.register" for row in sheet.iter_rows(min_row=2, values_only=True))
    formula_targets = [row for row in sheet.iter_rows(min_row=2) if row[3].value == "=1+1"]
    assert formula_targets
    assert all(cell.data_type == "s" for cell in formula_targets[0])
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `cd progeny-platform/backend && python -m pytest tests/test_platform.py -q -k activity`  
Expected: FAIL because `/api/analytics/activity` and `/api/analytics/activity.xlsx` return 404.

### Task 2: Add openpyxl dependency

**Files:**
- Modify: `backend/requirements.txt`

- [ ] **Step 1: Add the pinned dependency**

Append this line after `reportlab>=4.2,<5`:

```text
openpyxl>=3.1,<4
```

- [ ] **Step 2: Install locally**

Run: `cd progeny-platform/backend && python -m pip install openpyxl`  
Expected: `Successfully installed ... openpyxl ...` or an already-satisfied message.

### Task 3: Implement activity endpoints

**Files:**
- Modify: `backend/app/routers/analytics.py`

- [ ] **Step 1: Add imports and role alias**

Replace the import block at lines 1-23 with:

```python
"""Aggregations and exports. Targets are never reported as achieved results."""
import csv
import io
import json
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from openpyxl import Workbook
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..engine.irrigation import kwh_per_m3, water_saving_pct
from ..models import (
    Alert, AuditLog, CropImage, Device, Farm, Field, IrrigationEvent,
    IrrigationZone, PlcState, SoilRecord, Telemetry, utcnow,
)
from ..security import require_role
from ..serializers import many

router = APIRouter(prefix="/api/analytics", tags=["analytics"])
Farmer = Annotated[dict, Depends(require_role())]
Operator = Annotated[dict, Depends(require_role("technical_operator"))]
```

- [ ] **Step 2: Add shared row query and JSON preview endpoint**

Append after `report_pdf`:

```python
def _activity_rows(db: Session, days: int) -> list[AuditLog]:
    since = utcnow() - timedelta(days=days)
    return (db.query(AuditLog)
            .filter(AuditLog.created_at >= since)
            .order_by(AuditLog.created_at.desc())
            .all())


@router.get("/activity")
def activity_log(user: Operator, db: Session = Depends(get_db),
                 days: int = Query(default=30, ge=1, le=365)) -> dict:
    return {
        "days": days,
        "items": [{
            "timestamp": row.created_at.isoformat(),
            "actor": row.actor,
            "action": row.action,
            "target": row.target,
            "result": row.result,
            "detail": row.detail,
        } for row in _activity_rows(db, days)],
        "note": "Audit records only. A logged request is not proof of physical execution.",
    }
```

- [ ] **Step 3: Add XLSX export endpoint**

Append after `activity_log`:

```python
@router.get("/activity.xlsx")
def export_activity_xlsx(user: Operator, db: Session = Depends(get_db),
                         days: int = Query(default=30, ge=1, le=365)) -> Response:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Activity"
    headers = ["timestamp", "actor", "action", "target", "result", "detail"]
    for column, header in enumerate(headers, 1):
        cell = sheet.cell(row=1, column=column, value=header)
        cell.data_type = "s"
    for record_number, row in enumerate(_activity_rows(db, days), 2):
        values = [
            row.created_at.isoformat(), row.actor, row.action, row.target, row.result,
            json.dumps(row.detail, ensure_ascii=False, sort_keys=True, default=str),
        ]
        for column, value in enumerate(values, 1):
            cell = sheet.cell(row=record_number, column=column, value="" if value is None else str(value))
            cell.data_type = "s"
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions
    for column, width in {"A": 22, "B": 28, "C": 24, "D": 24, "E": 14, "F": 70}.items():
        sheet.column_dimensions[column].width = width
    buffer = io.BytesIO()
    workbook.save(buffer)
    filename = f"progeny-activity-{utcnow().date().isoformat()}.xlsx"
    return Response(
        content=buffer.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd progeny-platform/backend && python -m pytest tests/test_platform.py -q -k activity`  
Expected: 2 passed.

### Task 4: Add frontend Activity Log page

**Files:**
- Create: `frontend/src/pages/ActivityLog.tsx`

- [ ] **Step 1: Write the complete page**

Create `frontend/src/pages/ActivityLog.tsx` with:

```tsx
import { useState } from 'react'
import { Download } from 'lucide-react'
import { Badge, Card, Field, PageHeader, ResourceView, SimpleTable, SourceTag } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { fmt } from '../lib/utils'

export function ActivityLog() {
  const { toast, status } = useApp()
  const [days, setDays] = useState(30)
  const [busy, setBusy] = useState(false)
  const activity = useResource<any>(`/api/analytics/activity?days=${days}`, [days])
  const rows = activity.data?.items ?? []

  const download = async () => {
    if (busy) return
    setBusy(true)
    try {
      const filename = `progeny-activity-${new Date().toISOString().slice(0, 10)}.xlsx`
      await api.download(`/api/analytics/activity.xlsx?days=${days}`, filename)
      toast('Activity workbook downloaded.', 'success')
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Activity Log"
        subtitle="Recorded actions and outcomes from PROGENY. A logged request is not proof of physical execution."
        visual="/images/lora-field-gateway.webp"
        actions={<SourceTag source={status?.source} />}
      />
      <Card>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <Field label="Period"><select className="input w-40" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 365 days</option>
          </select></Field>
          <button className="btn-primary ml-auto" disabled={busy} onClick={download} aria-busy={busy}>
            <Download className="h-4 w-4" aria-hidden /> {busy ? 'Preparing…' : 'Download Excel'}
          </button>
        </div>
        <ResourceView state={activity}>
          {(data) => <SimpleTable
            columns={[
              { key: 'timestamp', label: 'Time', render: (r) => fmt.date(r.timestamp) },
              { key: 'actor', label: 'Actor' },
              { key: 'action', label: 'Action' },
              { key: 'target', label: 'Target' },
              { key: 'result', label: 'Result', render: (r) => <Badge value={r.result} /> },
            ]}
            rows={rows}
            empty="No activity recorded in this period."
          />}
        </ResourceView>
        <p className="mt-3 text-xs text-muted">{activity.data?.note} The workbook also includes the full detail column.</p>
      </Card>
    </div>
  )
}
```

- [ ] **Step 2: Build the frontend**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: TypeScript and Vite complete; a chunk-size warning is acceptable.

### Task 5: Wire activity route

**Files:**
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Import the page**

Add after the `Analytics` import:

```tsx
import { ActivityLog } from './pages/ActivityLog'
```

- [ ] **Step 2: Add the route**

Add after the `/analytics` route:

```tsx
<Route path="/activity" element={<ActivityLog />} />
```

- [ ] **Step 3: Confirm backend gate remains authoritative**

Run: `cd progeny-platform/backend && python -m pytest tests/test_platform.py -q -k rbac_or_activity`  
Expected: farmer receives 403 for both activity endpoints; admin receives 200.

The technician shell from the role plan already includes the Activity Log entry in `frontend/src/lib/nav.ts` and `/activity` in the technician allowlist in `frontend/src/lib/role.ts`; no extra nav change is needed here. Farmers have neither the link nor route access.

### Task 6: Verify without committing

- [ ] **Step 1: Run full backend tests**

Run: `cd progeny-platform/backend && python -m pytest tests -q`  
Expected: all tests pass; pre-existing deprecation warnings are acceptable.

- [ ] **Step 2: Run full frontend build**

Run: `cd progeny-platform/frontend && npm run build`  
Expected: build succeeds.

- [ ] **Step 3: Browser check**

Open the app as `admin@progeny.local` / `DemoPass123!`, visit `/activity`, select each period, and click **Download Excel**. Confirm the browser saves a `.xlsx` file that opens in a spreadsheet app with columns `timestamp`, `actor`, `action`, `target`, `result`, `detail`. Confirm a farmer cannot see or reach the Activity Log page.

**Leave changes uncommitted.** The user explicitly requires all work to remain uncommitted in the working directory; do not run `git add` or `git commit` for this plan.
