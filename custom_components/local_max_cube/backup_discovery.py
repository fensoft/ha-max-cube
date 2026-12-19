"""Remember imported-backup discovery ownership across unload and removal."""
import asyncio
import json
import logging
import re

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)
_TOPIC = re.compile(r'homeassistant/sensor/max_([0-9A-F]{6})_([0-9A-F]{6})_backup/config')


def _store(hass):
    from homeassistant.helpers.storage import Store
    return Store(hass, 1, DOMAIN + '.backup_discovery', atomic_writes=True)


def _topics(value):
    return {topic for topic in value if isinstance(topic, str) and _TOPIC.fullmatch(topic)} if isinstance(value, list) else set()


async def async_track(hass):
    """Adopt existing retained announcements as well as future imports.

    The integration is a singleton. Only the exact discovery schema emitted by
    its legacy backup importer is adopted, never firmware/device discovery.
    """
    from homeassistant.components import mqtt
    store = _store(hass)
    topics = _topics(await store.async_load())
    lock = asyncio.Lock()
    stopped = False

    async def message(msg):
        if stopped:
            return
        match = _TOPIC.fullmatch(msg.topic)
        if not match or not msg.payload or len(msg.payload) > 8192:
            return
        cube, address = match.groups()
        try:
            value = json.loads(msg.payload)
        except (ValueError, UnicodeError):
            return
        state_topic = f'max/backup/{cube}/{address}'
        if (not isinstance(value, dict)
                or value.get('uniq_id') != f'max_{address}_backup_configuration'
                or value.get('stat_t') != state_topic
                or value.get('json_attr_t') != state_topic
                or value.get('dev') != {'ids': [f'max_{address}']}):
            return
        async with lock:
            if msg.topic not in topics:
                updated = topics | {msg.topic}
                await store.async_save(sorted(updated))
                topics.add(msg.topic)

    unsubscribe = await mqtt.async_subscribe(hass, 'homeassistant/sensor/+/config', message, 1)

    async def stop():
        nonlocal stopped
        if not stopped:
            stopped = True
            unsubscribe()
        # All callbacks accepted before shutdown enter this FIFO lock before
        # yielding. Drain their writes before the removal hook loads the store.
        async with lock:
            pass

    return stop


async def async_remove(hass):
    """Delete only owned discovery, not backup data or radio configuration."""
    from homeassistant.components import mqtt
    store = _store(hass)
    remaining = _topics(await store.async_load())
    for topic in sorted(remaining):
        try:
            await asyncio.wait_for(
                mqtt.async_publish(hass, topic, '', qos=1, retain=True), timeout=10)
        except Exception:
            # Removal can also run with MQTT offline. Keep the record for a
            # later reinstall/removal and give an exact manual cleanup target.
            _LOGGER.warning('Could not clear retained backup discovery %s; '
                            'publish an empty retained payload to this topic when MQTT is available', topic)
        else:
            remaining.remove(topic)
    await store.async_save(sorted(remaining))
