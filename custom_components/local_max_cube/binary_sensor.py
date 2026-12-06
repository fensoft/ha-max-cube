"""Read-only room heat demand; never controls a boiler or other equipment."""
from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity

from .room_entities import RoomEntity, setup_room_platform

PARALLEL_UPDATES = 0


async def async_setup_entry(hass, entry, async_add_entities):
    setup_room_platform(hass, entry, async_add_entities, RoomHeatingDemand)


class RoomHeatingDemand(RoomEntity, BinarySensorEntity):
    """Demand follows coordinator hysteresis, debounce and freshness decisions."""

    entity_suffix = 'heating_demand'
    entity_label = 'heating demand'
    _attr_device_class = BinarySensorDeviceClass.HEAT

    @property
    def available(self):
        return self.room is not None and self.room['demand'] is not None

    @property
    def is_on(self):
        return self.room['demand'] if self.room is not None else None
