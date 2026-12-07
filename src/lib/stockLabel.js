// Stock message shown to customers.
// Pieces are made to order when allow_backorders is true: never show scarcity or "rupture" then.
export function stockInfo(product) {
  const qty = Number(product?.stock_quantity) || 0;
  const threshold = Number(product?.low_stock_threshold) || 5;
  if (product?.allow_backorders && qty <= threshold) {
    return { label: 'Fabriqué à la commande · expédition sous 5-7 jours', tone: 'neutral' };
  }
  if (qty <= 0) return { label: 'Rupture de stock', tone: 'warning' };
  if (qty <= threshold) return { label: `Plus que ${qty} en stock`, tone: 'warning' };
  return { label: 'En stock', tone: 'ok' };
}

export const STOCK_TONE_CLASS = {
  ok: 'text-green-600',
  neutral: 'text-muted-foreground',
  warning: 'text-destructive',
};
