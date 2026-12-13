# Designový systém RODINA / DOMÁCNOST

Jednotný vizuální jazyk pro obě aplikace. Inspirace: Apple iOS (Inset Grouped seznamy, systémová paleta, SF Pro).

## Jak převzít do aplikace DOMÁCNOST

Zkopírujte beze změny:

```
src/styles/tokens.css     designové tokeny (barvy, stíny, světlý/tmavý režim, grafy)
src/styles/index.css      napojení na Tailwind CSS 4 (@theme), základní styly, animace
src/ui/                   komponenty (nezávislé na databázi)
```

Závislosti: `react`, `tailwindcss` + `@tailwindcss/vite`, `lucide-react`, `clsx`. Volitelně `react-router-dom` (komponenta `Row` s `to`).
Aplikaci obalte `<FeedbackProvider>` (toasty, potvrzovací a textové dialogy).

## Tokeny

| Token | Tailwind třída | Použití |
|---|---|---|
| `--ds-bg` | `bg-bg` | pozadí aplikace (#f2f2f7 / #000) |
| `--ds-surface` | `bg-surface` | karty a seznamy (bílá / #1c1c1e) |
| `--ds-surface-2` | `bg-surface-2` | postranní panel |
| `--ds-fill`, `--ds-fill-2` | `bg-fill`, `bg-fill-2` | pole formulářů, hover |
| `--ds-separator` | `border-separator` | oddělovače |
| `--ds-label` / `-2` / `-3` | `text-label`, `text-secondary`, `text-tertiary` | text |
| `--ds-accent` | `bg-accent`, `text-accent` | primární akce (systémová modrá) |
| `--ds-green`, `--ds-red`, `--ds-orange` | `text-success`, `text-danger`, `text-warning` | stavy |
| `--ds-chart-income`, `--ds-chart-expense` | – | grafy (ověřeno pro barvoslepost a kontrast) |

Tmavý režim se přepíná automaticky podle systému, ručně atributem `data-theme="light|dark"` na `<html>`.

Typografie: systémové písmo (`-apple-system`, SF Pro). Velikosti: titulek stránky 28/34 px bold, nadpis sekce 13 px uppercase, text 15–17 px, popisky 13 px. Zaoblení: karty 16 px, pole 10 px, listy 14 px.

## Komponenty (`src/ui`)

| Komponenta | Popis |
|---|---|
| `Button` | varianty `primary`, `secondary`, `tinted`, `plain`, `danger`; velikosti `sm/md/lg` |
| `IconButton` | kulaté ikonové tlačítko s povinným `label` (přístupnost) |
| `Card`, `SectionTitle`, `PageHeader` | karty a záhlaví stránek (velký titulek ve stylu iOS) |
| `Group`, `Row`, `KV`, `IconTile` | seskupené seznamy (Inset Grouped), řádky s ikonou, hodnotou, šipkou, akcemi |
| `Segmented` | přepínač segmentů |
| `SearchField` | vyhledávací pole |
| `Badge`, `Dot`, `Avatar`, `ProgressBar`, `Stat`, `EmptyState` | drobné prvky a prázdné stavy |
| `Field`, `Input`, `TextArea`, `Select`, `MoneyInput`, `Toggle`, `ColorPicker`, `FormGrid`, `FormSection` | formuláře (chyby a nápovědy u polí) |
| `Sheet` | modální list – na mobilu zespodu, na větších displejích uprostřed; Esc, zámek scrollu, fokus |
| `Menu` | kontextová nabídka (popover) |
| `useToast`, `useConfirm`, `usePrompt`, `Banner` | zpětná vazba, potvrzení (vč. opsání textu u destruktivních akcí), zadání textu |

## Zásady

- Minimum prvků na obrazovce; detaily až po rozkliknutí.
- Akce „Zrušit“ vlevo, „Uložit“ vpravo v záhlaví listu.
- Destruktivní akce červeně a vždy s potvrzením; přednost má archivace.
- Ikony výhradně z Lucide, tloušťka 1,8–2.
- Animace krátké (180–260 ms), respektují `prefers-reduced-motion`.
- Navigace: < 768 px spodní lišta (5 položek + „Více“), ≥ 768 px postranní panel.
