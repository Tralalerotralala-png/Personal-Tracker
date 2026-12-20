const TYPES=['task','note','expense'];
export async function loadHub(store) {
  const rows = await store.list('settings', { where: r => /^hub_(task|note|expense):/.test(r.key) || r.key.startsWith('item_tracking:') });
  const types = Object.fromEntries(TYPES.map(type => [type, rows.filter(r => r.key.startsWith(`hub_${type}:`)).map(r => ({...r.value, id:r.key.split(':')[1], lastChangedAt:r.updated_at||r.created_at||r.value?.lastChangedAt||null}))]));
  types.tracking = Object.fromEntries(rows.filter(r=>r.key.startsWith('item_tracking:')).map(r=>[r.key.slice(14),r.value]));
  return types;
}
