/**
 * Veřejná adresa synchronizační služby (Supabase). Klíč je „publishable“ – je určen
 * k vložení do aplikace a sám o sobě nedává přístup k žádným datům: každý záznam
 * je chráněn přihlášením (Row Level Security) a navíc zašifrován v zařízení.
 */
export const SYNC_URL = import.meta.env.VITE_SYNC_URL || 'https://xwgooosamqwqtmfqszdp.supabase.co';
export const SYNC_KEY = import.meta.env.VITE_SYNC_KEY || 'sb_publishable_bAsyb-QM-WTIKMTnupeYuw_96P23wrQ';
