export const formatDateBR = (iso: string) => {
  if (!iso) return '';
  if (iso.includes('/')) return iso;
  const parts = iso.split('-');
  if (parts.length === 3) {
    // If it's a timestamp like 2026-06-24T12:00:00Z, split by T first
    const datePart = parts[2].split('T')[0];
    return `${datePart}/${parts[1]}/${parts[0]}`;
  }
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('pt-BR');
  } catch (e) {
    return iso;
  }
};
