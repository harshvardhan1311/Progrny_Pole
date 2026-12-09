"""Singleton adapter registry shared by routers and diagnostics."""
from .modbus import ModbusAdapter
from .mqtt import MqttBridge

mqtt = MqttBridge()
modbus = ModbusAdapter()


def startup() -> None:
    """Attempt connections only when configured; failures are reported, never simulated."""
    for adapter in (mqtt, modbus):
        try:
            adapter.connect()
        except Exception as exc:  # noqa: BLE001
            adapter.error = str(exc)


def shutdown() -> None:
    for adapter in (mqtt, modbus):
        adapter.close()


def status() -> dict:
    return {"mqtt": mqtt.status(), "modbus": modbus.status()}
