"""Hardware abstraction contracts. UI and API code never speak a wire protocol."""
from abc import ABC, abstractmethod
from typing import Any


class Adapter(ABC):
    name: str = "base"

    @abstractmethod
    def status(self) -> dict[str, Any]:
        """Return connection state without ever claiming a simulated device is connected."""

    @abstractmethod
    def connect(self) -> None:
        ...

    @abstractmethod
    def close(self) -> None:
        ...


class CommandGateway(Adapter):
    @abstractmethod
    def send_irrigation_command(self, command: dict[str, Any]) -> dict[str, Any]:
        """Forward a permitted command to the PLC gateway. Never bypass interlocks."""

    @abstractmethod
    def read_plc_state(self) -> dict[str, Any]:
        ...


class TelemetryTransport(Adapter):
    @abstractmethod
    def publish(self, topic: str, payload: dict[str, Any]) -> None:
        ...
