export type Cents = number;

const NBSP = '\u00a0';
const MINUS = '\u2212';

const formatters = new Map<number, Intl.NumberFormat>();
function numberFormat(decimals: number): Intl.NumberFormat {
  let f = formatters.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(decimals, f);
  }
  return f;
}

export function formatMoney(
  cents: Cents,
  opts: { decimals?: 0 | 2 | 6; sign?: boolean } = {},
): string {
  const { decimals = 0, sign = false } = opts;
  const body = `Rs${NBSP}${numberFormat(decimals).format(Math.abs(cents) / 100)}`;
  if (cents < 0) return `${MINUS}${body}`;
  return sign && cents > 0 ? `+${body}` : body;
}

export function formatCompact(cents: Cents): string {
  const rupees = Math.abs(cents) / 100;
  const prefix = cents < 0 ? MINUS : '';
  if (rupees >= 1_000_000) {
    const m = (rupees / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return `${prefix}Rs${NBSP}${m}M`;
  }
  return `${prefix}Rs${NBSP}${Math.round(rupees / 1000)}k`;
}
