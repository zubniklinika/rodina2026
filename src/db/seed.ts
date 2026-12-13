import type { Category, CategoryScope } from './types';

const now = () => new Date().toISOString();

function cat(id: string, scope: CategoryScope, name: string, color: string, order: number, extra: Partial<Category> = {}): Category {
  const t = now();
  return { id, scope, name, color, order, parentId: null, archived: 0, createdAt: t, updatedAt: t, ...extra };
}

/** Výchozí kategorie – uživatel je může libovolně upravit, přidat nebo smazat. */
export function defaultCategories(): Category[] {
  return [
    // Finance – příjmy
    cat('fin-salary', 'finance', 'Mzda a plat', '#34c759', 1, { direction: 'income' }),
    cat('fin-business', 'finance', 'Podnikání', '#30b0c7', 2, { direction: 'income' }),
    cat('fin-benefits', 'finance', 'Dávky a příspěvky', '#5ac8fa', 3, { direction: 'income' }),
    cat('fin-invest-income', 'finance', 'Výnosy z investic', '#00c7be', 4, { direction: 'income' }),
    cat('fin-other-income', 'finance', 'Ostatní příjmy', '#64d2ff', 5, { direction: 'income' }),
    // Finance – výdaje
    cat('fin-housing', 'finance', 'Bydlení a energie', '#007aff', 10, { direction: 'expense' }),
    cat('fin-food', 'finance', 'Potraviny a domácnost', '#ff9500', 11, { direction: 'expense' }),
    cat('fin-transport', 'finance', 'Doprava a auto', '#5856d6', 12, { direction: 'expense' }),
    cat('fin-insurance', 'finance', 'Pojištění', '#af52de', 13, { direction: 'expense' }),
    cat('fin-health', 'finance', 'Zdraví', '#ff2d55', 14, { direction: 'expense' }),
    cat('fin-education', 'finance', 'Vzdělávání a kroužky', '#ffcc00', 15, { direction: 'expense' }),
    cat('fin-leisure', 'finance', 'Volný čas a cestování', '#ff3b30', 16, { direction: 'expense' }),
    cat('fin-loans', 'finance', 'Splátky úvěrů', '#8e8e93', 17, { direction: 'expense' }),
    cat('fin-subscriptions', 'finance', 'Předplatné a služby', '#a2845e', 18, { direction: 'expense' }),
    cat('fin-other-expense', 'finance', 'Ostatní výdaje', '#636366', 19, { direction: 'expense' }),
    cat('fin-savings', 'finance', 'Spoření a investice', '#32ade6', 20, { direction: 'both' }),

    // Majetek
    cat('ast-realestate', 'asset', 'Nemovitosti', '#007aff', 1),
    cat('ast-vehicles', 'asset', 'Automobily', '#5856d6', 2),
    cat('ast-financial', 'asset', 'Finanční majetek', '#34c759', 3),
    cat('ast-investments', 'asset', 'Investice', '#ff9500', 4),
    cat('ast-other', 'asset', 'Ostatní majetek', '#8e8e93', 5),

    // Dokumenty (složky; podsložky přes parentId)
    cat('doc-personal', 'document', 'Osobní dokumenty', '#007aff', 1),
    cat('doc-id', 'document', 'Doklady a identifikace', '#5856d6', 2),
    cat('doc-realestate', 'document', 'Nemovitosti', '#34c759', 3),
    cat('doc-cars', 'document', 'Automobily', '#ff9500', 4),
    cat('doc-finance', 'document', 'Finance a bankovnictví', '#30b0c7', 5),
    cat('doc-insurance', 'document', 'Pojištění', '#af52de', 6),
    cat('doc-contracts', 'document', 'Smlouvy', '#a2845e', 7),
    cat('doc-health', 'document', 'Zdravotní dokumenty', '#ff2d55', 8),
    cat('doc-school', 'document', 'Škola a vzdělávání', '#ffcc00', 9),
    cat('doc-other', 'document', 'Ostatní dokumenty', '#8e8e93', 10),
    ...receiptCategories(),
  ];
}

/** Kategorie účtenek – id používá i automatické třídění položek (features/receipts/parse.ts). */
export function receiptCategories(): Category[] {
  return [
    cat('rcp-groceries', 'receipt', 'Potraviny a nápoje', '#34c759', 1),
    cat('rcp-drugstore', 'receipt', 'Drogerie a kosmetika', '#ff9f0a', 2),
    cat('rcp-household', 'receipt', 'Domácnost', '#ff9500', 3),
    cat('rcp-restaurant', 'receipt', 'Restaurace a kavárny', '#ff6482', 4),
    cat('rcp-health', 'receipt', 'Zdraví a lékárna', '#ff2d55', 5),
    cat('rcp-children', 'receipt', 'Děti', '#32ade6', 6),
    cat('rcp-clothing', 'receipt', 'Oblečení a obuv', '#af52de', 7),
    cat('rcp-electronics', 'receipt', 'Elektronika', '#007aff', 8),
    cat('rcp-furniture', 'receipt', 'Nábytek a bydlení', '#a2845e', 9),
    cat('rcp-car', 'receipt', 'Auto a pohonné hmoty', '#5856d6', 10),
    cat('rcp-construction', 'receipt', 'Stavba a opravy', '#c98a00', 11),
    cat('rcp-garden', 'receipt', 'Zahrada', '#00a79d', 12),
    cat('rcp-leisure', 'receipt', 'Volný čas a sport', '#ff3b30', 13),
    cat('rcp-services', 'receipt', 'Služby a doprava', '#8e8e93', 14),
    cat('rcp-other', 'receipt', 'Ostatní', '#636366', 15),
  ];
}
