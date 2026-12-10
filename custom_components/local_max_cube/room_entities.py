"""Shared push-driven room entity identity, discovery and lifecycle."""
from hashlib import sha256

from .const import DOMAIN


def setup_room_platform(hass, entry, async_add_entities, entity_type):
    """Discover new room keys without duplicating entities on telemetry updates."""
    coordinator = hass.data[DOMAIN]['coordinator']
    known = set()

    def discover():
        additions = []
        for room in coordinator.rooms:
            key = room['key']
            if key not in known:
                known.add(key)
                additions.append(entity_type(coordinator, entry.entry_id, key))
        if additions:
            async_add_entities(additions)

    entry.async_on_unload(coordinator.listen(discover))
    discover()


class RoomEntity:
    """Mixin: resolve current data by stable key, never retain a stale reading."""

    _attr_should_poll = False
    _attr_has_entity_name = False
    entity_suffix = ''
    entity_label = ''

    def __init__(self, coordinator, entry_id, room_key):
        super().__init__()
        self.coordinator = coordinator
        self.room_key = room_key
        self._room_name = self.room['name']
        digest = sha256(room_key.encode('utf-8')).hexdigest()
        self._attr_unique_id = f'{entry_id}_room_{digest}_{self.entity_suffix}'

    @property
    def room(self):
        return next((room for room in self.coordinator.rooms if room['key'] == self.room_key), None)

    @property
    def name(self):
        room = self.room
        if room is not None:
            self._room_name = room['name']
        return f'{self._room_name} {self.entity_label}'

    @property
    def extra_state_attributes(self):
        room = self.room or {}
        return {'room_key': self.room_key, 'known': room.get('known', 0),
                'total': room.get('total', 0), 'pending': room.get('pending', False),
                'reason': room.get('reason', 'Room removed'),
                'source': room.get('source'), 'source_address': room.get('source_address'),
                'current_temperature': room.get('current_temperature'),
                'target_temperature': room.get('target_temperature'),
                'temperature_deficit': room.get('temperature_deficit'),
                'temperature_source': room.get('temperature_source'),
                'rule': room.get('rule'),
                'warnings': room.get('warnings', []),
                **{key: value for key, value in self.coordinator.demand.settings.items() if key != 'room_rules'}}

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        self.async_on_remove(self.coordinator.listen(self.async_write_ha_state))
