"""Official HA backup hooks: flush configuration snapshots, never radio replay."""


async def async_pre_backup(hass):
    """Save a fresh snapshot atomically in HA .storage before every backup."""
    for manager in tuple(hass.data.get('local_max_cube', {}).get('backup_managers', ())):
        await manager.async_create(reason='ha_backup')


async def async_post_backup(hass):
    """No configuration is paused or published during backup."""
