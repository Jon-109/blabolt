'use client'

import { memo, useCallback, useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import { Card, CardContent } from '@/app/(components)/ui/card'
import { Input } from '@/app/(components)/ui/input'
import { ListChecks, PlusCircle, Trash2 } from 'lucide-react'
import { useToast, Toast } from '@/app/(components)/shared/Toast';
import FormField from '@/app/(components)/templates/shared/FormField';
import { formatCurrencyInput as formatSharedCurrencyInput, parseCurrencyInputValue, sanitizeCurrencyInput } from '@/lib/currency-input';

export type DebtCategory = 'REAL_ESTATE' | 'VEHICLE_EQUIPMENT' | 'CREDIT_CARD' | 'LINE_OF_CREDIT' | 'OTHER';

interface BusinessDebtsStepProps {
  onNext: () => void;
  onBack: () => void;
  isFormValid?: (valid: boolean) => void;
  onFormDataChange: (data: Debt[]) => void;
  onProgressChange?: (progress: {
    categoryCounts: Record<DebtCategory, number>;
    answeredCategories: Record<DebtCategory, boolean>;
  }) => void;
  initialData?: Debt[];
  initialNoDebtCategories?: Partial<Record<DebtCategory, boolean>>;
  onNoDebtCategoriesChange?: (value: Record<DebtCategory, boolean>) => void;
  showCompletionProgress?: boolean;
}

// --- Export Debt interface from this file ---
export interface Debt {
  category: DebtCategory;
  description: string;
  monthlyPayment: string;
  originalLoanAmount: string;
  outstandingBalance: string;
  notes?: string;
}

export interface BusinessDebtsStepHandle {
  validate: () => boolean;
}

const emptyDebt = (category: DebtCategory): Debt => ({
  category,
  description: '',
  monthlyPayment: '',
  originalLoanAmount: '',
  outstandingBalance: '',
});

// Add descriptions to categories
const categories: { id: DebtCategory; name: string; description: string }[] = [
  { id: 'REAL_ESTATE', name: 'Real Estate', description: 'Loans secured by property for business use.' },
  { id: 'VEHICLE_EQUIPMENT', name: 'Vehicle/Equipment', description: 'Loans for business vehicles or equipment.' },
  { id: 'CREDIT_CARD', name: 'Credit Card', description: 'Balances on business credit cards.' },
  { id: 'LINE_OF_CREDIT', name: 'Line of Credit', description: 'Revolving credit lines for business use.' },
  { id: 'OTHER', name: 'Other', description: 'Any other miscellaneous business debts.' },
];

export { categories, emptyDebt };

// Placeholder map for descriptions
const descriptionPlaceholders: Record<DebtCategory, string> = {
  REAL_ESTATE: 'E.g., 123 Main St, San Francisco, CA',
  VEHICLE_EQUIPMENT: 'E.g., 2022 Ford F-150',
  CREDIT_CARD: 'E.g., Chase Ink Business',
  LINE_OF_CREDIT: 'E.g., Wells Fargo LOC',
  OTHER: 'E.g., SBA EIDL Loan',
};

const categoryGuidance: Record<DebtCategory, { intro: string; examples: string }> = {
  REAL_ESTATE: {
    intro: 'Add business real estate loans or mortgages secured by property used for the business.',
    examples: 'Examples: office building mortgage, warehouse loan, commercial property note.',
  },
  VEHICLE_EQUIPMENT: {
    intro: 'Add loans or leases for business vehicles, machinery, or equipment.',
    examples: 'Examples: work truck loan, equipment financing, trailer loan, machinery lease.',
  },
  CREDIT_CARD: {
    intro: 'Add business credit cards that carry a balance or require monthly payments.',
    examples: 'Examples: Chase Ink, Amex Business, Capital One Spark.',
  },
  LINE_OF_CREDIT: {
    intro: 'Add active business lines of credit, whether fully drawn or only partially used.',
    examples: 'Examples: bank operating line, SBA line of credit, short-term revolving credit.',
  },
  OTHER: {
    intro: 'Add any other business debt that does not fit the categories above.',
    examples: 'Examples: SBA EIDL, seller note, tax payment plan, merchant cash advance.',
  },
};

const categoryFieldLabels: Record<DebtCategory, { description: string; original: string; balance: string; payment: string }> = {
  REAL_ESTATE: {
    description: 'Property / Lender Description',
    original: 'Original Loan Amount',
    balance: 'Current Balance',
    payment: 'Monthly Payment',
  },
  VEHICLE_EQUIPMENT: {
    description: 'Vehicle / Equipment Description',
    original: 'Original Loan Amount',
    balance: 'Current Balance',
    payment: 'Monthly Payment',
  },
  CREDIT_CARD: {
    description: 'Card Name / Issuer',
    original: 'Credit Limit',
    balance: 'Current Balance',
    payment: 'Monthly Payment',
  },
  LINE_OF_CREDIT: {
    description: 'Lender / LOC Description',
    original: 'Credit Limit',
    balance: 'Current Drawn Balance',
    payment: 'Monthly Payment',
  },
  OTHER: {
    description: 'Debt Description',
    original: 'Original Loan Amount',
    balance: 'Current Balance',
    payment: 'Monthly Payment',
  },
};

const parseCurrencyInput = (value: string | undefined): string => {
  if (!value) return '';
  return sanitizeCurrencyInput(value);
};

const formatCurrency = (value: string | undefined): string => {
  if (value === undefined || value === null) return '';
  const formatted = formatSharedCurrencyInput(value);
  return formatted ? `$${formatted}` : '';
};

const parseCurrencyNumber = (value: string | undefined): number => {
  return parseCurrencyInputValue(value) ?? 0;
};

const MAX_ROWS = 5;

// constants for input length limits
const DESCRIPTION_MAX_LEN = 40;
// State to track if the user has started adding the first debt in a category
type AddingFirstDebtState = Partial<Record<DebtCategory, boolean>>;

const BusinessDebtsStep = forwardRef<BusinessDebtsStepHandle, BusinessDebtsStepProps>((
  { 
    isFormValid, 
    onFormDataChange, 
    onProgressChange,
    initialData = [],
    initialNoDebtCategories = {},
    onNoDebtCategoriesChange,
    showCompletionProgress = true,
  }, 
  ref // The ref passed from the parent
) => {
  // Destructure state and functions from the updated hook
  const { showToast, message, visible, closeToast } = useToast();

  // Initialize debts from initialData
  const [debts, setDebts] = useState<Record<DebtCategory, ReadonlyArray<Debt>>>(() => {
    const initialDebts: Record<DebtCategory, Debt[]> = {
      REAL_ESTATE: [],
      VEHICLE_EQUIPMENT: [],
      CREDIT_CARD: [],
      LINE_OF_CREDIT: [],
      OTHER: [],
    };

    // Populate from initialData
    initialData.forEach(debt => {
      if (initialDebts[debt.category]) {
        initialDebts[debt.category].push(debt);
      }
    });

    // Ensure each category has at least one (potentially empty) entry
    categories.forEach(cat => {
      if (initialDebts[cat.id].length === 0) {
        initialDebts[cat.id].push(emptyDebt(cat.id));
      }
    });
    return initialDebts as Record<DebtCategory, ReadonlyArray<Debt>>;
  });

  // State to track if user clicked 'Add' for the first entry
  const [isAddingFirstDebt, setIsAddingFirstDebt] = useState<AddingFirstDebtState>({});
  const [answeredCategories, setAnsweredCategories] = useState<Record<DebtCategory, boolean>>({
    REAL_ESTATE: Boolean(initialNoDebtCategories.REAL_ESTATE) || initialData.some((debt) => debt.category === 'REAL_ESTATE'),
    VEHICLE_EQUIPMENT: Boolean(initialNoDebtCategories.VEHICLE_EQUIPMENT) || initialData.some((debt) => debt.category === 'VEHICLE_EQUIPMENT'),
    CREDIT_CARD: Boolean(initialNoDebtCategories.CREDIT_CARD) || initialData.some((debt) => debt.category === 'CREDIT_CARD'),
    LINE_OF_CREDIT: Boolean(initialNoDebtCategories.LINE_OF_CREDIT) || initialData.some((debt) => debt.category === 'LINE_OF_CREDIT'),
    OTHER: Boolean(initialNoDebtCategories.OTHER) || initialData.some((debt) => debt.category === 'OTHER'),
  });
  const [noDebtCategories, setNoDebtCategories] = useState<Record<DebtCategory, boolean>>({
    REAL_ESTATE: Boolean(initialNoDebtCategories.REAL_ESTATE),
    VEHICLE_EQUIPMENT: Boolean(initialNoDebtCategories.VEHICLE_EQUIPMENT),
    CREDIT_CARD: Boolean(initialNoDebtCategories.CREDIT_CARD),
    LINE_OF_CREDIT: Boolean(initialNoDebtCategories.LINE_OF_CREDIT),
    OTHER: Boolean(initialNoDebtCategories.OTHER),
  });

  // State to track the first input field with a validation error
  const [errorFields, setErrorFields] = useState<Record<string, boolean>>({});
  const debtSectionTopRef = useRef<HTMLElement | null>(null);

  // --- Validation Logic --- 
  const runValidation = useCallback((): boolean => { 
    setErrorFields({}); // Clear previous errors
    let firstErrorId = ''; // Initialize as empty string instead of null
    let validationPassed = true;
    const currentErrors: Record<string, boolean> = {}; // Local errors for this validation run
    let combinedErrorMessage: string = ''; // To accumulate messages

    // Helper to add error and update state
    const flagError = (fieldId: string, message: string) => {
        currentErrors[fieldId] = true;
        if (!firstErrorId) firstErrorId = fieldId;
        validationPassed = false;
        // Append message only if it's not already present
        if (!combinedErrorMessage.includes(message)) {
            combinedErrorMessage += (combinedErrorMessage ? ' ' : '') + message;
        }
    };

    // Iterate over each category and its entries
    for (const categoryId of Object.keys(debts) as DebtCategory[]) {
      const categoryDebts = debts[categoryId] || [];
      const hasStartedEntry = Boolean(isAddingFirstDebt[categoryId]) || categoryDebts.some((entry) =>
        entry.description || entry.monthlyPayment || entry.originalLoanAmount || entry.outstandingBalance
      );
      if (!hasStartedEntry && !noDebtCategories[categoryId]) {
        const categoryName = categories.find((category) => category.id === categoryId)?.name || 'this category';
        flagError(`debt-${categoryId}-none`, `Confirm whether the business has ${categoryName.toLowerCase()} debt.`);
      }
      for (let index = 0; index < categoryDebts.length; index++) {
        const entry = categoryDebts[index];
        if (!entry) continue; // Skip if entry is undefined

        // Check if this is just an empty placeholder row that hasn't been interacted with
        // We identify this if it's the first and only row, hasn't been 'added', and all fields are empty.
        const isEmptyPlaceholder =
          index === 0 &&
          categoryDebts.length === 1 &&
          !isAddingFirstDebt[categoryId] &&
          entry.description === '' &&
          entry.monthlyPayment === '' &&
          entry.originalLoanAmount === '' &&
          entry.outstandingBalance === '';

        // --- FIX: If this is an untouched placeholder, skip validation for this entry ---
        if (isEmptyPlaceholder) continue;

        // --- FIX: If ALL fields are empty, skip validation for this entry (covers accidental extra rows) ---
        const allFieldsEmpty =
          entry.description === '' &&
          entry.monthlyPayment === '' &&
          entry.originalLoanAmount === '' &&
          entry.outstandingBalance === '';
        if (allFieldsEmpty && index > 0) continue;

        // --- Universal Validation: Description and Payment are required for all entered debts --- 
        const descFilled = entry.description.trim() !== '';
        const paymentFilled = parseCurrencyInput(entry.monthlyPayment) !== '';
        const fieldIdPrefix = `debt-${categoryId}-${index}`;
        const descriptionFieldId = `${fieldIdPrefix}-description`;
        const paymentFieldId = `${fieldIdPrefix}-monthlyPayment`;
        const categoryName = categories.find(c => c.id === categoryId)?.name;
        const safeCategoryName = String(categoryName || categoryId || 'this category');

        if (!descFilled) {
          const descMessage = `Description is required for ${safeCategoryName}.`;
          flagError(descriptionFieldId, descMessage);
        }
        if (!paymentFilled) {
          const paymentMessage = `Monthly Payment is required for ${safeCategoryName}.`;
          flagError(paymentFieldId, paymentMessage);
        }
      }
    }

    setErrorFields(currentErrors);

    if (!validationPassed) {
      // Use logical OR for defaulting, ensuring a string is always passed
      const finalMessage = combinedErrorMessage || 'Please fill in all required debt fields.';
      // Explicitly check if finalMessage is a truthy string before showing toast
      if (finalMessage) {
          showToast(String(finalMessage)); // Force conversion to string
      }
      
      // Focus the first element with an error
      if (firstErrorId) {
        // Use timeout to ensure DOM is updated before focusing
        setTimeout(() => {
          const element = document.getElementById(firstErrorId);
          if (element) {
            element.scrollIntoView({ behavior: 'smooth', block: 'center' });
            element.focus({ preventScroll: true });
          }
        }, 100); // Small delay to allow DOM update
      }
      return false; // Validation failed
    }

    isFormValid?.(validationPassed); // Notify parent
    return true; // Validation passed
  }, [debts, isFormValid, showToast, isAddingFirstDebt, noDebtCategories]);

  // Use useImperativeHandle to expose the validate function via the ref
  useImperativeHandle(ref, () => ({
    validate: runValidation
  }));

  const handleEntryChange = useCallback((categoryId: DebtCategory, index: number, field: keyof Debt, value: string) => {
    setNoDebtCategories((prev) => ({ ...prev, [categoryId]: false }));
    setAnsweredCategories((prev) => ({ ...prev, [categoryId]: true }));
    // Enforce character limits for description
    if (field === 'description') {
      value = value.slice(0, DESCRIPTION_MAX_LEN);
    }
    setDebts((prev: Record<DebtCategory, ReadonlyArray<Debt>>) => {
      const entries = prev[categoryId];
      if (!entries || !entries[index]) return prev;

      const updatedEntries = [...entries];
      let newValue = value;

      // For currency fields, parse, then store only digits
      if (field === 'originalLoanAmount' || field === 'outstandingBalance' || field === 'monthlyPayment') {
        const digits = parseCurrencyInput(value);
        newValue = digits; // Store only digits
      } else {
        newValue = value; // Store raw value for non-currency fields
      }

      updatedEntries[index] = {
        ...entries[index],
        [field]: newValue,
      };

      return {
        ...prev,
        [categoryId]: updatedEntries
      };
    });
  }, []);

  const removeEntry = useCallback((categoryId: DebtCategory, index: number) => {
    setDebts((prev: Record<DebtCategory, ReadonlyArray<Debt>>) => {
      const entries = prev[categoryId];
      if (!entries) return prev;

      const updatedEntries = entries.filter((_, i) => i !== index);

      // If removing the last entry, add back an empty placeholder
      if (updatedEntries.length === 0) {
        updatedEntries.push(emptyDebt(categoryId));
        // Also reset the 'adding' state for this category
        setIsAddingFirstDebt(addState => ({ ...addState, [categoryId]: false }));
        setAnsweredCategories((answerState) => ({ ...answerState, [categoryId]: false }));
        setNoDebtCategories((noDebtState) => ({ ...noDebtState, [categoryId]: false }));
      }

      return {
        ...prev,
        [categoryId]: updatedEntries as ReadonlyArray<Debt>
      };
    });
    // Note: No toast needed here unless requested
  }, []);

  const addEntry = useCallback((categoryId: DebtCategory) => {
    setDebts((prev: Record<DebtCategory, ReadonlyArray<Debt>>) => {
      const currentEntries = [...(prev[categoryId] || [])];
      const hasOnlyEmptyPlaceholder =
        currentEntries.length === 1 &&
        currentEntries[0] &&
        currentEntries[0].description.trim() === '' &&
        currentEntries[0].monthlyPayment.trim() === '' &&
        currentEntries[0].originalLoanAmount.trim() === '' &&
        currentEntries[0].outstandingBalance.trim() === '';

      const nextEntries = hasOnlyEmptyPlaceholder
        ? [emptyDebt(categoryId)]
        : [...currentEntries, emptyDebt(categoryId)];

      return {
        ...prev,
        [categoryId]: nextEntries.slice(0, MAX_ROWS) as ReadonlyArray<Debt>,
      };
    });
    setIsAddingFirstDebt((prev) => ({ ...prev, [categoryId]: true }));
    setAnsweredCategories((prev) => ({ ...prev, [categoryId]: true }));
    setNoDebtCategories((prev) => ({ ...prev, [categoryId]: false }));
  }, []);

  const handleNoDebtChange = useCallback((categoryId: DebtCategory, checked: boolean) => {
    setNoDebtCategories((prev) => ({ ...prev, [categoryId]: checked }));
    setAnsweredCategories((prev) => ({ ...prev, [categoryId]: checked }));
    setErrorFields((prev) => {
      const next = { ...prev };
      delete next[`debt-${categoryId}-none`];
      return next;
    });
  }, []);

  useEffect(() => {
    onNoDebtCategoriesChange?.(noDebtCategories);
  }, [noDebtCategories, onNoDebtCategoriesChange]);

  // --- Utility: Flatten and filter debts for parent ---
  function getFlatDebts(debtsObj: Record<DebtCategory, ReadonlyArray<Debt>>): Debt[] {
    return Object.values(debtsObj)
      .flat()
      .filter(d => d.description || d.monthlyPayment || d.originalLoanAmount || d.outstandingBalance); // Exclude empty placeholders
  }

  const onDebtChange = useRef(onFormDataChange);
  useEffect(() => { onDebtChange.current = onFormDataChange; }, [onFormDataChange]);
  useEffect(() => {
    const flatDebts = getFlatDebts(debts);
    onDebtChange.current(flatDebts);
  }, [debts]);

  // --- Sync debts state with initialData if it changes (e.g., after async draft restore) ---
  useEffect(() => {
    // Empty UI rows are not persisted and should not trigger a reinitialization.
    if (
      initialData &&
      JSON.stringify(initialData) !== JSON.stringify(getFlatDebts(debts))
    ) {
      // Re-initialize debts state from new initialData
      const initialDebts: Record<DebtCategory, Debt[]> = {
        REAL_ESTATE: [],
        VEHICLE_EQUIPMENT: [],
        CREDIT_CARD: [],
        LINE_OF_CREDIT: [],
        OTHER: [],
      };
      initialData.forEach(debt => {
        if (initialDebts[debt.category]) {
          initialDebts[debt.category].push(debt);
        }
      });
      categories.forEach(cat => {
        if (initialDebts[cat.id].length === 0) {
          initialDebts[cat.id].push(emptyDebt(cat.id));
        }
      });
      setDebts(initialDebts as Record<DebtCategory, ReadonlyArray<Debt>>);
      setAnsweredCategories({
        REAL_ESTATE: noDebtCategories.REAL_ESTATE || initialDebts.REAL_ESTATE.some((debt) => debt.description || debt.monthlyPayment || debt.originalLoanAmount || debt.outstandingBalance),
        VEHICLE_EQUIPMENT: noDebtCategories.VEHICLE_EQUIPMENT || initialDebts.VEHICLE_EQUIPMENT.some((debt) => debt.description || debt.monthlyPayment || debt.originalLoanAmount || debt.outstandingBalance),
        CREDIT_CARD: noDebtCategories.CREDIT_CARD || initialDebts.CREDIT_CARD.some((debt) => debt.description || debt.monthlyPayment || debt.originalLoanAmount || debt.outstandingBalance),
        LINE_OF_CREDIT: noDebtCategories.LINE_OF_CREDIT || initialDebts.LINE_OF_CREDIT.some((debt) => debt.description || debt.monthlyPayment || debt.originalLoanAmount || debt.outstandingBalance),
        OTHER: noDebtCategories.OTHER || initialDebts.OTHER.some((debt) => debt.description || debt.monthlyPayment || debt.originalLoanAmount || debt.outstandingBalance),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(initialData)]);

  const getCategoryEntryCount = useCallback((categoryId: DebtCategory) => {
    const categoryDebts = debts[categoryId] || [];
    if (categoryDebts.length === 0) return 0;

    const onlyEmptyPlaceholder =
      categoryDebts.length === 1 &&
      !isAddingFirstDebt[categoryId] &&
      categoryDebts[0]?.description.trim() === '' &&
      categoryDebts[0]?.monthlyPayment.trim() === '' &&
      categoryDebts[0]?.originalLoanAmount.trim() === '' &&
      categoryDebts[0]?.outstandingBalance.trim() === '';

    return onlyEmptyPlaceholder ? 0 : categoryDebts.length;
  }, [debts, isAddingFirstDebt]);

  useEffect(() => {
    if (!onProgressChange) return;

    const categoryCounts = categories.reduce((acc, category) => {
      acc[category.id] = getCategoryEntryCount(category.id);
      return acc;
    }, {} as Record<DebtCategory, number>);

    onProgressChange({
      categoryCounts,
      answeredCategories,
    });
  }, [answeredCategories, getCategoryEntryCount, onProgressChange]);

  const isEntryComplete = useCallback((entry: Debt) => {
    return entry.description.trim() !== '' && parseCurrencyInput(entry.monthlyPayment) !== '';
  }, []);

  const isCategoryComplete = useCallback((categoryId: DebtCategory) => {
    const count = getCategoryEntryCount(categoryId);
    if (count === 0) return noDebtCategories[categoryId];
    const categoryDebts = debts[categoryId] || [];
    return categoryDebts.slice(0, count).every(isEntryComplete);
  }, [debts, getCategoryEntryCount, isEntryComplete, noDebtCategories]);

  const completedCategoryCount = categories.filter((category) => isCategoryComplete(category.id)).length;
  const completionPercent = Math.round((completedCategoryCount / categories.length) * 100);

  const categorySummary = categories.map((category) => {
    const categoryDebts = (debts[category.id] || []).slice(0, getCategoryEntryCount(category.id));
    const monthlyPayment = categoryDebts.reduce((sum, debt) => sum + parseCurrencyNumber(debt.monthlyPayment), 0);
    const yearlyPayment = monthlyPayment * 12;
    const totalBalance = categoryDebts.reduce((sum, debt) => sum + parseCurrencyNumber(debt.outstandingBalance), 0);
    const totalOriginal = categoryDebts.reduce((sum, debt) => sum + parseCurrencyNumber(debt.originalLoanAmount), 0);
    const utilization =
      (category.id === 'CREDIT_CARD' || category.id === 'LINE_OF_CREDIT') && totalOriginal > 0
        ? (totalBalance / totalOriginal) * 100
        : null;

    return {
      category,
      accounts: categoryDebts.length,
      monthlyPayment,
      yearlyPayment,
      totalBalance,
      totalOriginal,
      utilization,
    };
  });

  const totals = categorySummary.reduce(
    (acc, row) => {
      acc.accounts += row.accounts;
      acc.monthlyPayment += row.monthlyPayment;
      acc.yearlyPayment += row.yearlyPayment;
      acc.totalBalance += row.totalBalance;
      acc.totalOriginal += row.totalOriginal;
      return acc;
    },
    { accounts: 0, monthlyPayment: 0, yearlyPayment: 0, totalBalance: 0, totalOriginal: 0 },
  );

  const revolvingTotals = categorySummary
    .filter((row) => row.category.id === 'CREDIT_CARD' || row.category.id === 'LINE_OF_CREDIT')
    .reduce(
      (acc, row) => {
        acc.totalBalance += row.totalBalance;
        acc.totalOriginal += row.totalOriginal;
        return acc;
      },
      { totalBalance: 0, totalOriginal: 0 },
    );
  const overallUtilization =
    revolvingTotals.totalOriginal > 0 ? (revolvingTotals.totalBalance / revolvingTotals.totalOriginal) * 100 : null;

  return (
    <div className="space-y-4">
      <Toast message={message} visible={visible} onClose={closeToast} />
      <section
        ref={debtSectionTopRef}
        className="rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-sm sm:p-4"
      >
        <div className="mb-3 flex items-start gap-3">
          <ListChecks className="mt-1 h-5 w-5 shrink-0 text-cyan-800" />
          <div>
            <h2 className="text-lg font-black text-slate-950">Business debts</h2>
            <p className="mt-0.5 max-w-4xl text-xs leading-5 text-slate-600">Add each obligation or confirm none. Only the description and monthly payment are required.</p>
          </div>
        </div>

        {showCompletionProgress && (
          <div className="mb-3 rounded-2xl border border-sky-200 bg-gradient-to-r from-cyan-100/80 via-white to-emerald-100/80 p-3 shadow-sm">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">Form completion</div>
              <div className="text-sm font-bold text-slate-900">{completionPercent}%</div>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,#0284c7_0%,#14b8a6_55%,#16a34a_100%)] transition-all duration-500"
                style={{ width: `${completionPercent}%` }}
              />
            </div>
          </div>
        )}

        <div className="grid items-start gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {categories.map((category) => {
            const categoryDebts = debts[category.id] || [];
            const categoryCount = getCategoryEntryCount(category.id);
            const visibleDebts = categoryDebts.slice(0, Math.max(categoryCount, isAddingFirstDebt[category.id] ? 1 : 0));
            const labels = categoryFieldLabels[category.id];
            const guidance = categoryGuidance[category.id];
            const categoryComplete = isCategoryComplete(category.id);

            if (!visibleDebts.length && noDebtCategories[category.id]) {
              return (
                <div key={category.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                  <h3 className="text-sm font-bold text-emerald-950">{category.name}</h3>
                  <label className="flex cursor-pointer items-center gap-2 py-1 text-xs font-semibold text-emerald-900">
                    <input type="checkbox" checked onChange={() => handleNoDebtChange(category.id, false)} className="h-4 w-4 accent-emerald-800" />
                    No {category.name.toLowerCase()} debt
                  </label>
                </div>
              );
            }

            return (
              <div key={category.id} className={`rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:p-3 ${visibleDebts.length > 0 ? 'md:col-span-2 xl:col-span-3' : ''}`}>
                <div className="max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{category.name}</h3>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${categoryCount > 0 || noDebtCategories[category.id] ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {categoryCount > 0 ? `${categoryCount} added` : noDebtCategories[category.id] ? 'Confirmed none' : 'Response needed'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-4 text-slate-600">{guidance.intro}</p>
                  <details className="mt-0.5 text-[11px] leading-4 text-slate-500">
                    <summary className="cursor-pointer font-semibold text-slate-500">Examples</summary>
                    <p className="mt-0.5">{guidance.examples}</p>
                  </details>
                </div>

                {visibleDebts.length === 0 ? (
                  <div className={`mt-3 rounded-xl border bg-white p-3 ${errorFields[`debt-${category.id}-none`] ? 'border-rose-400' : 'border-slate-300'}`}>
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                      <button type="button" onClick={() => addEntry(category.id)} disabled={categoryCount >= MAX_ROWS} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50">
                        <PlusCircle className="h-4 w-4" />
                        Add {category.name}
                      </button>
                      <label id={`debt-${category.id}-none`} className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold leading-5 text-slate-700">
                        <input type="checkbox" checked={noDebtCategories[category.id]} onChange={(event) => handleNoDebtChange(category.id, event.target.checked)} className="h-4 w-4 shrink-0 rounded border-slate-300 text-cyan-700 focus:ring-cyan-600" />
                        <span>No {category.name.toLowerCase()} debt</span>
                      </label>
                    </div>
                    {errorFields[`debt-${category.id}-none`] ? <p className="mt-2 text-xs font-semibold text-rose-600">Add an account or confirm there is no debt in this category.</p> : null}
                  </div>
                ) : (
                  <div className="mt-3 space-y-3">
                    {visibleDebts.map((entry, index) => {
                      const fieldIdPrefix = `debt-${category.id}-${index}`;
                      const descriptionId = `${fieldIdPrefix}-description`;
                      const monthlyPaymentId = `${fieldIdPrefix}-monthlyPayment`;

                      return (
                        <Card key={`${fieldIdPrefix}-entry`} className="border-slate-200 bg-white shadow-sm">
                          <CardContent className="space-y-2.5 p-2.5 sm:p-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="text-sm font-semibold text-slate-900">
                                {category.name} #{index + 1}
                              </div>
                              <button
                                type="button"
                                onClick={() => removeEntry(category.id, index)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                                aria-label={`Delete ${category.name} entry ${index + 1}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete entry
                              </button>
                            </div>

                            <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
                              <FormField
                                label={labels.description}
                                htmlFor={descriptionId}
                                required
                                error={errorFields[descriptionId] ? 'Description is required.' : undefined}
                                className="md:col-span-2 xl:col-span-1"
                              >
                                <Input
                                  id={descriptionId}
                                  type="text"
                                  placeholder={descriptionPlaceholders[category.id]}
                                  value={entry.description}
                                  onChange={(e) => handleEntryChange(category.id, index, 'description', e.target.value)}
                                  maxLength={DESCRIPTION_MAX_LEN}
                                />
                              </FormField>

                              <FormField
                                label={labels.original}
                                htmlFor={`${fieldIdPrefix}-originalAmount`}
                              >
                                <Input
                                  id={`${fieldIdPrefix}-originalAmount`}
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="$0"
                                  value={formatCurrency(entry.originalLoanAmount)}
                                  onChange={(e) => handleEntryChange(category.id, index, 'originalLoanAmount', e.target.value)}
                                />
                              </FormField>

                              <FormField
                                label={labels.balance}
                                htmlFor={`${fieldIdPrefix}-balance`}
                              >
                                <Input
                                  id={`${fieldIdPrefix}-balance`}
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="$0"
                                  value={formatCurrency(entry.outstandingBalance)}
                                  onChange={(e) => handleEntryChange(category.id, index, 'outstandingBalance', e.target.value)}
                                />
                              </FormField>

                              <FormField
                                label={labels.payment}
                                htmlFor={monthlyPaymentId}
                                required
                                help="Use the required monthly payment."
                                error={errorFields[monthlyPaymentId] ? 'Monthly payment is required.' : undefined}
                              >
                                <Input
                                  id={monthlyPaymentId}
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="$0"
                                  value={formatCurrency(entry.monthlyPayment)}
                                  onChange={(e) => handleEntryChange(category.id, index, 'monthlyPayment', e.target.value)}
                                />
                              </FormField>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                    {categoryCount < MAX_ROWS ? (
                      <button
                        type="button"
                        onClick={() => addEntry(category.id)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 sm:w-auto"
                      >
                        <PlusCircle className="h-4 w-4" />
                        Add {category.name}
                      </button>
                    ) : null}
                  </div>
                )}

                {categoryCount >= MAX_ROWS ? (
                  <p className="mt-3 text-xs font-medium text-slate-500">Maximum of {MAX_ROWS} entries reached for {category.name}.</p>
                ) : null}

                {!categoryComplete && categoryCount > 0 ? (
                  <p className="mt-3 text-sm font-semibold text-amber-700">Add a description and monthly payment for each listed account.</p>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {totals.accounts > 0 ? (
      <section className="rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-sm sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">Live Summary</div>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900">Debt summary</h2>
          </div>
          <div className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {totals.accounts} total accounts
          </div>
        </div>

        <details className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <summary className="cursor-pointer text-xs font-black uppercase tracking-[0.1em] text-slate-600">Category detail</summary>
        <div className="mt-2 overflow-x-auto bg-white">
          <table className="w-full min-w-[560px] border-collapse text-sm md:min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="w-[28%] py-2 pr-3">Category</th>
                <th className="px-2 py-2 text-right">Monthly Payment</th>
                <th className="hidden px-2 py-2 text-right md:table-cell">Yearly Payment</th>
                <th className="px-2 py-2 text-right">Total Balance</th>
                <th className="px-2 py-2 text-right">Original / Limit</th>
                <th className="px-2 py-2 text-right">Utilization</th>
              </tr>
            </thead>
            <tbody>
              {categorySummary.map((row) => (
                <tr key={row.category.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-medium text-slate-900">
                    {row.category.name} ({row.accounts})
                  </td>
                  <td className="px-2 py-2 text-right text-slate-700">${row.monthlyPayment.toLocaleString()}</td>
                  <td className="hidden px-2 py-2 text-right text-slate-700 md:table-cell">${row.yearlyPayment.toLocaleString()}</td>
                  <td className="px-2 py-2 text-right text-slate-700">${row.totalBalance.toLocaleString()}</td>
                  <td className="px-2 py-2 text-right text-slate-700">{row.totalOriginal > 0 ? `$${row.totalOriginal.toLocaleString()}` : 'N/A'}</td>
                  <td className="px-2 py-2 text-right text-slate-700">{row.utilization !== null ? `${row.utilization.toFixed(1)}%` : 'N/A'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-300 bg-slate-50 text-sm font-semibold text-slate-900">
                <td className="py-2 pr-3">Total ({totals.accounts})</td>
                <td className="px-2 py-2 text-right">${totals.monthlyPayment.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</td>
                <td className="hidden px-2 py-2 text-right md:table-cell">${totals.yearlyPayment.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</td>
                <td className="px-2 py-2 text-right">${totals.totalBalance.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</td>
                <td className="px-2 py-2 text-right">{totals.totalOriginal > 0 ? `$${totals.totalOriginal.toLocaleString()}` : 'N/A'}</td>
                <td className="px-2 py-2 text-right">{overallUtilization !== null ? `${overallUtilization.toFixed(1)}%` : 'N/A'}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        </details>

        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <div className="rounded-lg bg-blue-50 px-2 py-2 text-center">
            <div className="text-xs font-semibold uppercase tracking-wide text-blue-700">Total Monthly Payment</div>
            <div className="mt-1 text-base font-bold text-blue-800">${totals.monthlyPayment.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</div>
          </div>
          <div className="rounded-lg bg-indigo-50 px-2 py-2 text-center">
            <div className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Total Yearly Payment</div>
            <div className="mt-1 text-base font-bold text-indigo-800">${totals.yearlyPayment.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</div>
          </div>
          <div className="rounded-lg bg-rose-50 px-2 py-2 text-center">
            <div className="text-xs font-semibold uppercase tracking-wide text-rose-700">Total Balance</div>
            <div className="mt-1 text-base font-bold text-rose-800">${totals.totalBalance.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</div>
          </div>
          <div className="rounded-lg bg-emerald-50 px-2 py-2 text-center">
            <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Revolving Utilization</div>
            <div className="mt-1 text-base font-bold text-emerald-800">
              {overallUtilization !== null ? `${overallUtilization.toFixed(1)}%` : 'N/A'}
            </div>
          </div>
        </div>
      </section>
      ) : null}
    </div>
  );
});

BusinessDebtsStep.displayName = 'BusinessDebtsStep'; // Good practice for debugging

export function getDebtsByCategory(debts: Debt[]): Record<DebtCategory, Debt[]> {
  const grouped: Record<DebtCategory, Debt[]> = {
    REAL_ESTATE: [],
    VEHICLE_EQUIPMENT: [],
    CREDIT_CARD: [],
    LINE_OF_CREDIT: [],
    OTHER: [],
  };
  debts.forEach((debt) => {
    grouped[debt.category].push(debt);
  });
  (Object.keys(grouped) as DebtCategory[]).forEach((cat) => {
    while (grouped[cat].length < 5) {
      grouped[cat].push(emptyDebt(cat));
    }
    grouped[cat] = grouped[cat].slice(0, 5);
  });
  return grouped;
}

export default memo(BusinessDebtsStep); // Export the memoized component
