// Shared library documents are synced by comparing device and cloud edits
// against the same starting version.
export const isSharedLibrary = (table, key) =>
  table === 'settings' && (key === 'game_library_v1' || key === 'other_media_library_v1');

const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
export function sameJson(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((value, i) => sameJson(value, b[i]));
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameJson(a[key], b[key]));
  }
  return false;
}

const strings = rows => Array.isArray(rows) && rows.every(row => typeof row === 'string');
const entriesById = rows => new Map(rows.map(row => [row.id, row]));
const hasIds = rows => rows.every(row => typeof row?.id === 'string') && entriesById(rows).size === rows.length;

function mergeOrder(base, device, cloud, merged, choose) {
  // Compare the relative order of shared existing entries. An addition or
  // deletion alone does not count as a reorder.
  const common = new Set(base.filter(id => merged.has(id) && device.includes(id) && cloud.includes(id)));
  const shared = ids => ids.filter(id => common.has(id));
  const before = shared(base), local = shared(device), remote = shared(cloud);
  let primary = cloud, secondary = device;
  if (!sameJson(local, before) && (sameJson(remote, before) || choose(local, remote) === local)) {
    primary = device;
    secondary = cloud;
  }
  const order = primary.filter(id => merged.has(id));
  for (const [i, id] of secondary.entries()) {
    if (!merged.has(id) || order.includes(id)) continue;
    const next = secondary.slice(i + 1).find(candidate => order.includes(candidate));
    if (next === undefined) order.push(id);
    else order.splice(order.indexOf(next), 0, id);
  }
  return order.map(id => merged.get(id));
}

export function mergeLibraryValue(base, device, cloud, { preferDevice = false } = {}) {
  let conflict = false;
  function choose(local, remote) {
    if (!sameJson(local, remote)) conflict = true;
    return preferDevice ? local : remote;
  }
  function merge(before, local, remote, path) {
    if (sameJson(local, remote)) return remote;
    if (sameJson(local, before)) return remote;
    if (sameJson(remote, before)) return local;
    const field = path.at(-1);
    if (path.length === 3 && path[0] === 'games' && field === 'lastOpened') {
      return String(local ?? '') > String(remote ?? '') ? local : remote;
    }
    if (isObject(local) && isObject(remote) && (before === undefined || isObject(before))) {
      const keys = new Set([...Object.keys(remote), ...Object.keys(local)]);
      return Object.fromEntries([...keys].flatMap(key => {
        const value = merge(before?.[key], local[key], remote[key], [...path, key]);
        return value === undefined ? [] : [[key, value]];
      }));
    }
    const arrays = [before ?? [], local, remote];
    const unordered = field === 'platformLabels' || path[0] === 'deletedItems';
    if ((unordered || path[0] === 'shelvesByKind' || field === 'shelves' || field === 'customShelves') &&
        arrays.every(strings)) {
      const [old, ours, theirs] = arrays.map(rows => [...new Set(rows)]);
      const ids = new Set([...theirs, ...ours]);
      const merged = new Map([...ids].filter(id => merge(old.includes(id), ours.includes(id), theirs.includes(id), []))
        .map(id => [id, id]));
      return unordered ? [...merged.values()] : mergeOrder(old, ours, theirs, merged, choose);
    }
    if (arrays.every(rows => Array.isArray(rows) && hasIds(rows))) {
      const [old, ours, theirs] = arrays.map(entriesById);
      const merged = new Map();
      for (const id of new Set([...theirs.keys(), ...ours.keys()])) {
        const value = merge(old.get(id), ours.get(id), theirs.get(id), [...path, id]);
        if (value !== undefined) merged.set(id, value);
      }
      return mergeOrder([...old.keys()], [...ours.keys()], [...theirs.keys()], merged, choose);
    }
    return choose(local, remote);
  }

  const value = merge(base, device, cloud, []);
  if (!isObject(value)) return { value, conflict };

  // Older clients still use deletion markers. Keep them consistent with the
  // selected records so those clients cannot bring back a removed title.
  const result = { ...value };
  for (const kind of ['games', 'books', 'films', 'albums']) {
    if (!Array.isArray(value[kind])) continue;
    const cloudDeleted = new Set(cloud?.deletedItems?.[kind] || []);
    const oldIds = new Set((base?.[kind] || []).map(row => row.id));
    result[kind] = value[kind].filter(row => !cloudDeleted.has(row.id) || oldIds.has(row.id) ||
      (base?.deletedItems?.[kind]?.includes(row.id) && !device?.deletedItems?.[kind]?.includes(row.id)));
    const kept = new Set(result[kind].map(row => row.id));
    const removed = (cloud?.[kind] || []).filter(row => row.id && !kept.has(row.id)).map(row => row.id);
    const deleted = [...new Set([...(value.deletedItems?.[kind] || []), ...removed])].filter(id => !kept.has(id));
    if (deleted.length || value.deletedItems?.[kind])
      result.deletedItems = { ...result.deletedItems, [kind]: deleted };
  }
  return { value: result, conflict };
}

export function mergeLibraryRows(base, device, cloud, options) {
  // A document-wide deletion is compared as a single operation.
  const content = row => row && !row.deleted_at ? row.value : undefined;
  const { value, conflict } = mergeLibraryValue(content(base), content(device), content(cloud), options);
  return {
    row: value === undefined
      ? { ...(device.deleted_at ? device : cloud), key: device.key }
      : { ...device, value, deleted_at: null },
    conflict,
  };
}
