"""Optional Modbus TCP/RTU adapter. Register addresses are configuration, not code."""
import json
import logging
from pathlib import Path
from typing import Any

from ..config import settings
from .base import CommandGateway

log = logging.getLogger("progeny.modbus")


class ModbusAdapter(CommandGateway):
    name = "modbus"

    def __init__(self) -> None:
        self.client = None
        self.error: str | None = None
        self.mapping: dict[str, Any] = {}
        self.state = "AWAITING_CONFIGURATION"
        self._load_mapping()

    def _load_mapping(self) -> None:
        path = Path(settings.plc_register_map)
        if not path.is_absolute():
            path = Path(__file__).resolve().parents[2] / path
        if path.exists():
            self.mapping = json.loads(path.read_text(encoding="utf-8"))
            self.state = "CONFIGURED"
        else:
            self.error = f"Register map not found: {path}"

    def connect(self) -> None:
        if not settings.modbus_host:
            return
        try:
            from pymodbus.client import ModbusTcpClient
        except ImportError as exc:
            self.error = "pymodbus not installed"
            self.state = "UNAVAILABLE"
            raise RuntimeError(self.error) from exc
        try:
            self.client = ModbusTcpClient(settings.modbus_host, port=settings.modbus_port)
            self.state = "CONNECTED" if self.client.connect() else "DISCONNECTED"
        except Exception as exc:  # noqa: BLE001
            self.error = str(exc)
            self.state = "DISCONNECTED"

    def _read(self, key: str) -> float | None:
        spec = self.mapping.get(key)
        if not spec or self.client is None:
            return None
        result = self.client.read_holding_registers(
            int(spec["address"]), count=int(spec.get("count", 1)), unit=settings.modbus_unit_id
        )
        if result.isError():
            return None
        scale = float(spec.get("scale", 1))
        return result.registers[0] * scale

    def read_plc_state(self) -> dict[str, Any]:
        if self.client is None:
            return {"state": self.state, "note": "No Modbus connection; PLC state is unavailable"}
        values = {key: self._read(key) for key in self.mapping}
        return {"state": self.state, "values": values, "raw_mapping": list(self.mapping)}

    def send_irrigation_command(self, command: dict[str, Any]) -> dict[str, Any]:
        """Write a command register only; safety interlocks stay inside the PLC."""
        spec = self.mapping.get("command_register")
        if self.client is None or not spec:
            raise RuntimeError("Modbus adapter is not connected or command register is not mapped")
        value = 1 if command["action"] == "start" else 0
        self.client.write_register(int(spec["address"]), value, unit=settings.modbus_unit_id)
        return {"delivered": True, "register": spec["address"], "value": value}

    def status(self) -> dict[str, Any]:
        return {
            "adapter": self.name, "state": self.state, "host": settings.modbus_host,
            "mapped_registers": len(self.mapping), "error": self.error,
        }

    def close(self) -> None:
        if self.client:
            self.client.close()
            self.client = None
