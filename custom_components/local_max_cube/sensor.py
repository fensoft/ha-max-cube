"""Read-only maximum radiator valve opening for each configured room."""
from homeassistant.components.sensor import SensorEntity, SensorStateClass

from .room_entities import RoomEntity, setup_room_platform

PARALLEL_UPDATES = 0


async def async_setup_entry(hass, entry, async_add_entities):
    setup_room_platform(hass, entry, async_add_entities, RoomValveSensor)


class RoomValveSensor(RoomEntity, SensorEntity):
    """Expose the maximum only when every room member has a fresh reading."""

    entity_suffix = 'valve_opening'
    entity_label = 'maximum valve opening'
    _attr_native_unit_of_measurement = '%'
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_icon = 'mdi:valve'

    @property
    def available(self):
        room = self.room
        return (room is not None and room['total'] > 0 and room['known'] == room['total']
                and room['valve_opening'] is not None)

    @property
    def native_value(self):
        return self.room['valve_opening'] if self.available else None
