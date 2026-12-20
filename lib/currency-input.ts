const MAX_CURRENCY_INPUT_VALUE = 999_999_999.99;

export function sanitizeCurrencyInput(value: string, options: { allowNegative?: boolean; max?: number; maxDecimalPlaces?: number } = {}): string {
  const allowNegative = options.allowNegative === true;
  const max = options.max ?? MAX_CURRENCY_INPUT_VALUE;
  const negative = allowNegative && value.trim().startsWith('-');
  const cleaned = value.replace(/[^0-9.]/g, '');
  const firstDot = cleaned.indexOf('.');
  const merged = firstDot === -1
    ? cleaned
    : `${cleaned.slice(0, firstDot + 1)}${cleaned.slice(firstDot + 1).replace(/\./g, '')}`;
  const [integerPart = '', decimalPart] = merged.split('.');
  const numeric = Number(`${integerPart || '0'}${merged.includes('.') ? `.${decimalPart ?? ''}` : ''}`);

  if (Number.isFinite(numeric) && numeric > max) {
    return `${negative ? '-' : ''}${String(max)}`;
  }

  const maxDecimalPlaces = options.maxDecimalPlaces ?? 2;
  const limitedDecimal = merged.includes('.') ? `.${(decimalPart ?? '').slice(0, maxDecimalPlaces)}` : '';
  return `${negative ? '-' : ''}${integerPart}${limitedDecimal}`;
}

export function parseCurrencyInputValue(value: string | null | undefined): number | null {
  if (!value) return null;
  const normalized = value.replace(/[$,\s]/g, '').trim();
  if (!normalized || normalized === '-' || normalized === '.' || normalized === '-.') return null;
  const numeric = Number(normalized);
  return Number.isFinite(numeric) ? numeric : null;
}

export function formatCurrencyInput(value: string | number | null | undefined, options: { allowNegative?: boolean; maxDecimalPlaces?: number } = {}): string {
  if (value == null) return '';
  const raw = String(value);
  const sanitized = sanitizeCurrencyInput(raw, options);
  if (!sanitized || sanitized === '-' || sanitized === '.' || sanitized === '-.') return sanitized === '-' ? '-' : '';

  const negative = sanitized.startsWith('-');
  const unsigned = negative ? sanitized.slice(1) : sanitized;
  const hasDecimal = unsigned.includes('.');
  const [integerRaw = '', decimalRaw] = unsigned.split('.');
  const normalizedInteger = (integerRaw.replace(/^0+(?=\d)/, '') || (hasDecimal ? '0' : ''));
  if (!normalizedInteger && !hasDecimal) return negative ? '-' : '';

  const groupedInteger = normalizedInteger.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decimalSuffix = hasDecimal ? `.${decimalRaw ?? ''}` : '';
  return `${negative ? '-' : ''}${groupedInteger}${decimalSuffix}`;
}


export function formatCurrencyDisplay(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}
