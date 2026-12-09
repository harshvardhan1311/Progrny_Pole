"""Optional MQTT bridge: gateway -> telemetry ingestion and command publishing."""
import json
import logging
from typing import Any

from ..config import settings
from ..db import SessionLocal
from ..engine.telemetry import ingest
from ..events import publish
from .base import CommandGateway, TelemetryTransport

log = logging.getLogger("progeny.mqtt")


class MqttBridge(TelemetryTransport, CommandGateway):
    name = "mqtt"

    def __init__(self) -> None:
        self.client = None
        self.error: str | None = None
        self.connected = False
        self.messages = 0

    def connect(self) -> None:
        if not settings.mqtt_host:
            self.status_message = "AWAITING_CONFIGURATION"
            return
        try:
            import paho.mqtt.client as mqtt
        except ImportError as exc:
            self.error = "paho-mqtt not installed"
            self.status_message = "UNAVAILABLE"
            raise RuntimeError(self.error) from exc
        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        if settings.mqtt_username:
            client.username_pw_set(settings.mqtt_username, settings.mqtt_password)
        client.on_connect = self._on_connect
        client.on_message = self._on_message
        client.on_disconnect = self._on_disconnect
        try:
            client.connect(settings.mqtt_host, settings.mqtt_port, keepalive=60)
            client.loop_start()
            self.client = client
            self.status_message = "CONNECTING"
        except Exception as exc:  # noqa: BLE001 - connection diagnostics are surfaced to UI
            self.error = str(exc)
            self.status_message = "DISCONNECTED"

    def _on_connect(self, client, userdata, flags, reason_code, properties=None) -> None:
        self.connected = reason_code == 0
        self.status_message = "CONNECTED" if self.connected else "DISCONNECTED"
        if self.connected:
            client.subscribe(f"{settings.mqtt_topic_prefix}/telemetry/+")
            client.subscribe(f"{settings.mqtt_topic_prefix}/events/#")
            publish({"type": "connection", "adapter": "mqtt", "status": self.status_message})

    def _on_disconnect(self, client, userdata, flags, reason_code, properties=None) -> None:
        self.connected = False
        self.status_message = "DISCONNECTED"
        publish({"type": "connection", "adapter": "mqtt", "status": self.status_message})

    def _on_message(self, client, userdata, message) -> None:
        try:
            payload = json.loads(message.payload.decode("utf-8"))
            if "/telemetry/" not in message.topic:
                publish({"type": "raw_event", "topic": message.topic, "payload": payload})
                return
            db = SessionLocal()
            try:
                row = ingest(db, payload, source="hardware")
                publish({"type": "telemetry", "device_id": row.device_id, "field_id": row.field_id})
            finally:
                db.close()
            self.messages += 1
        except Exception as exc:  # noqa: BLE001
            log.warning("Rejected MQTT message on %s: %s", message.topic, exc)

    def publish(self, topic: str, payload: dict[str, Any]) -> None:
        if not self.connected or self.client is None:
            raise RuntimeError("MQTT bridge is not connected")
        self.client.publish(topic, json.dumps(payload), qos=1)

    def send_irrigation_command(self, command: dict[str, Any]) -> dict[str, Any]:
        topic = f"{settings.mqtt_topic_prefix}/commands/irrigation/{command['zone_id']}"
        self.publish(topic, command)
        return {"delivered": True, "topic": topic, "note": "PLC performs final safety validation"}

    def read_plc_state(self) -> dict[str, Any]:
        topic = f"{settings.mqtt_topic_prefix}/state/plc"
        self.publish(topic, {"request": "read_state"})
        return {"requested": True, "topic": topic}

    def status(self) -> dict[str, Any]:
        return {
            "adapter": self.name,
            "state": getattr(self, "status_message", "AWAITING_CONFIGURATION"),
            "connected": self.connected,
            "host": settings.mqtt_host,
            "messages_received": self.messages,
            "error": self.error,
        }

    def close(self) -> None:
        if self.client:
            self.client.loop_stop()
            self.client.disconnect()
            self.client = None
