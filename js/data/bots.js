// Termux-hosted bots shown on the Personal Tracker Overview list.
// Voltaire and Kemonito stay pinned at the top; later entries keep their relative order.

export const PINNED_BOT_IDS = ['voltaire', 'kemonito'];

export const TRACKED_BOTS = [
  { id: 'voltaire', name: 'Voltaire', kind: 'WhatsApp', host: 'Termux' },
  { id: 'kemonito', name: 'Kemonito', kind: 'Discord', host: 'Termux' },
];

export function orderedBots(list = TRACKED_BOTS) {
  const rows = Array.isArray(list) ? list.filter((bot) => bot && typeof bot.id === 'string') : [];
  const rank = (id) => {
    const index = PINNED_BOT_IDS.indexOf(id);
    return index < 0 ? PINNED_BOT_IDS.length : index;
  };
  return rows.slice().sort((a, b) => rank(a.id) - rank(b.id) || String(a.name || a.id).localeCompare(String(b.name || b.id)));
}
